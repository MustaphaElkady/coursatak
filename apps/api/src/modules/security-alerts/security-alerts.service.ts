import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AdminSecurityAction,
  DeviceBindingStatus,
  NotificationType,
  OfflineLicenseStatus,
  Prisma,
  SecurityAlertEventType,
  SecurityAlertStatus,
  UserStatus,
} from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildCursorMeta, clampLimit, decodeCursor } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { DRM_PROVIDER_PORT, DrmProviderPort } from '../../integrations/drm-provider/drm-provider.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class SecurityAlertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auditLogs: AuditLogsService,
    private readonly notifications: NotificationsService,
    @Inject(DRM_PROVIDER_PORT)
    private readonly drmProvider: DrmProviderPort,
  ) {}

  async list(query: {
    cursor?: string;
    limit?: number;
    status?: SecurityAlertStatus;
    eventType?: SecurityAlertEventType;
    studentId?: string;
    minRiskScore?: number;
  }) {
    const limit = clampLimit(query.limit);
    const decoded = decodeCursor(query.cursor);

    const where: Prisma.SecurityAlertWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.eventType ? { eventType: query.eventType } : {}),
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.minRiskScore !== undefined ? { riskScore: { gte: query.minRiskScore } } : {}),
      ...(decoded
        ? {
            OR: [
              { createdAt: { lt: decoded.createdAt } },
              { createdAt: decoded.createdAt, id: { lt: decoded.id } },
            ],
          }
        : {}),
    };

    const [openCount, rows] = await Promise.all([
      this.prisma.securityAlert.count({ where: { status: SecurityAlertStatus.OPEN } }),
      this.prisma.securityAlert.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              status: true,
              lastLoginAt: true,
              studentProfile: { select: { studentCode: true, university: true } },
            },
          },
          existingBinding: {
            select: {
              id: true,
              platform: true,
              deviceManufacturer: true,
              deviceModel: true,
              osVersion: true,
              appInstanceId: true,
              attestationStatus: true,
              status: true,
              firstBoundAt: true,
              lastSeenAt: true,
            },
          },
        },
      }),
    ]);

    const { items, pagination } = buildCursorMeta(rows, limit);
    return { items, pagination, openCount };
  }

  async findDetailOrThrow(alertId: string) {
    const alert = await this.prisma.securityAlert.findUnique({
      where: { id: alertId },
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            status: true,
            lastLoginAt: true,
            studentProfile: true,
          },
        },
        existingBinding: true,
        admin: { select: { id: true, fullName: true } },
        adminActions: {
          orderBy: { createdAt: 'desc' },
          include: { admin: { select: { id: true, fullName: true } } },
        },
      },
    });

    if (!alert) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const previousIncidents = await this.prisma.securityAlert.findMany({
      where: {
        studentId: alert.studentId,
        id: { not: alert.id },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: {
        id: true,
        eventType: true,
        riskScore: true,
        status: true,
        deviceModel: true,
        ipAddress: true,
        createdAt: true,
        resolvedAt: true,
      },
    });

    return {
      ...alert,
      previousIncidentsCount: previousIncidents.length,
      previousIncidents,
    };
  }

  async approveAndResetDevice(alertId: string, reason: string, actor: AuthenticatedUser) {
    const alert = await this.loadOpenAlertOrThrow(alertId);
    const now = new Date();

    const { updatedAlert, revokedBindingIds, revokedLicenses, studentNotification } =
      await this.prisma.$transaction(async (tx) => {
        const activeBindings = await tx.deviceBinding.findMany({
          where: { studentId: alert.studentId, status: DeviceBindingStatus.ACTIVE },
        });
        const bindingIds = activeBindings.map((b) => b.id);

        if (bindingIds.length > 0) {
          await tx.deviceBinding.updateMany({
            where: { id: { in: bindingIds } },
            data: {
              status: DeviceBindingStatus.REVOKED,
              revokedAt: now,
              revokedById: actor.id,
              revokeReason: reason,
            },
          });

          await tx.refreshToken.updateMany({
            where: { deviceBindingId: { in: bindingIds }, revokedAt: null },
            data: { revokedAt: now, revokeReason: 'APPROVE_AND_RESET_DEVICE' },
          });

          await tx.playbackSession.updateMany({
            where: { deviceBindingId: { in: bindingIds }, endedAt: null },
            data: { endedAt: now, terminationReason: 'DEVICE_RESET' },
          });
        }

        const activeLicenses = await tx.offlineLicense.findMany({
          where: {
            studentId: alert.studentId,
            status: {
              in: [
                OfflineLicenseStatus.ISSUED,
                OfflineLicenseStatus.DOWNLOADED,
                OfflineLicenseStatus.ACTIVE,
              ],
            },
          },
          select: { id: true, providerLicenseId: true },
        });

        if (activeLicenses.length > 0) {
          await tx.offlineLicense.updateMany({
            where: { id: { in: activeLicenses.map((l) => l.id) } },
            data: {
              status: OfflineLicenseStatus.REVOCATION_PENDING,
              revokedAt: now,
              revokeReason: `Device reset by admin: ${reason}`,
            },
          });
        }

        const resolved = await tx.securityAlert.update({
          where: { id: alert.id },
          data: {
            status: SecurityAlertStatus.APPROVED,
            adminId: actor.id,
            resolutionNote: reason,
            resolvedAt: now,
          },
        });

        await tx.adminAction.create({
          data: {
            alertId: alert.id,
            adminId: actor.id,
            action: AdminSecurityAction.APPROVE_AND_RESET_DEVICE,
            reason,
            beforeState: {
              alertStatus: alert.status,
              activeBindingIds: bindingIds,
            },
            afterState: {
              alertStatus: SecurityAlertStatus.APPROVED,
              revokedBindingIds: bindingIds,
              revokedLicensesCount: activeLicenses.length,
            },
          },
        });

        await this.auditLogs.record(
          {
            actorId: actor.id,
            actorRoles: actor.roles,
            action: 'SECURITY_ALERT_APPROVE_AND_RESET_DEVICE',
            targetType: 'SECURITY_ALERT',
            targetId: alert.id,
            ipAddress: actor.ipAddress,
            requestId: actor.requestId,
            metadata: {
              studentId: alert.studentId,
              revokedBindingIds: bindingIds,
              revokedLicensesCount: activeLicenses.length,
              reason,
            },
          },
          tx,
        );

        const notif = await this.notifications.persist(
          {
            userId: alert.studentId,
            type: NotificationType.DEVICE_RESET,
            titleAr: 'تمت الموافقة على إعادة تعيين الجهاز',
            titleEn: 'Device Reset Approved',
            bodyAr: 'يمكنك الآن تسجيل الدخول من جهازك الجديد لربطه بحسابك.',
            bodyEn: 'You can now sign in from your new device to bind it to your account.',
            payload: { alertId: alert.id },
          },
          tx,
        );

        return {
          updatedAlert: resolved,
          revokedBindingIds: bindingIds,
          revokedLicenses: activeLicenses,
          studentNotification: notif,
        };
      });

    for (const bindingId of revokedBindingIds) {
      await this.redis.markDeviceRevoked(bindingId);
    }

    for (const lic of revokedLicenses) {
      if (lic.providerLicenseId) {
        await this.drmProvider.revokeLicense(lic.providerLicenseId).catch(() => undefined);
      }
    }

    await this.notifications.dispatchPersistedNotification(studentNotification, 'HIGH');
    const openAlertCount = await this.prisma.securityAlert.count({
      where: { status: SecurityAlertStatus.OPEN },
    });
    this.notifications.emitSecurityAlertResolved({
      alertId: updatedAlert.id,
      status: updatedAlert.status,
      action: AdminSecurityAction.APPROVE_AND_RESET_DEVICE,
      adminId: actor.id,
      openAlertCount,
      resolvedAt: updatedAlert.resolvedAt?.toISOString(),
    });

    return updatedAlert;
  }

  async keepBlocked(alertId: string, reason: string, actor: AuthenticatedUser) {
    const alert = await this.loadOpenAlertOrThrow(alertId);
    const now = new Date();

    const updatedAlert = await this.prisma.$transaction(async (tx) => {
      const resolved = await tx.securityAlert.update({
        where: { id: alert.id },
        data: {
          status: SecurityAlertStatus.BLOCKED,
          adminId: actor.id,
          resolutionNote: reason,
          resolvedAt: now,
        },
      });

      await tx.adminAction.create({
        data: {
          alertId: alert.id,
          adminId: actor.id,
          action: AdminSecurityAction.KEEP_BLOCKED,
          reason,
          beforeState: {
            alertStatus: alert.status,
            existingBindingId: alert.existingBindingId,
          },
          afterState: {
            alertStatus: SecurityAlertStatus.BLOCKED,
            existingBindingPreserved: true,
          },
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'SECURITY_ALERT_KEEP_BLOCKED',
          targetType: 'SECURITY_ALERT',
          targetId: alert.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { studentId: alert.studentId, reason },
        },
        tx,
      );

      return resolved;
    });

    const openAlertCount = await this.prisma.securityAlert.count({
      where: { status: SecurityAlertStatus.OPEN },
    });
    this.notifications.emitSecurityAlertResolved({
      alertId: updatedAlert.id,
      status: updatedAlert.status,
      action: AdminSecurityAction.KEEP_BLOCKED,
      adminId: actor.id,
      openAlertCount,
      resolvedAt: updatedAlert.resolvedAt?.toISOString(),
    });

    return updatedAlert;
  }

  async permanentlyBan(alertId: string, reason: string, actor: AuthenticatedUser) {
    const alert = await this.loadOpenAlertOrThrow(alertId);
    const now = new Date();

    const { updatedAlert, blockedBindingIds, revokedLicenses } = await this.prisma.$transaction(
      async (tx) => {
        const activeBindings = await tx.deviceBinding.findMany({
          where: { studentId: alert.studentId, status: DeviceBindingStatus.ACTIVE },
        });
        const bindingIds = activeBindings.map((b) => b.id);

        await tx.user.update({
          where: { id: alert.studentId },
          data: {
            status: UserStatus.BANNED,
            statusReason: reason,
          },
        });

        await tx.refreshToken.updateMany({
          where: { userId: alert.studentId, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'PERMANENTLY_BAN' },
        });

        if (bindingIds.length > 0) {
          await tx.deviceBinding.updateMany({
            where: { id: { in: bindingIds } },
            data: {
              status: DeviceBindingStatus.BLOCKED,
              revokedAt: now,
              revokedById: actor.id,
              revokeReason: reason,
            },
          });
        }

        await tx.playbackSession.updateMany({
          where: { studentId: alert.studentId, endedAt: null },
          data: { endedAt: now, terminationReason: 'ACCOUNT_BANNED' },
        });

        const activeLicenses = await tx.offlineLicense.findMany({
          where: {
            studentId: alert.studentId,
            status: {
              in: [
                OfflineLicenseStatus.ISSUED,
                OfflineLicenseStatus.DOWNLOADED,
                OfflineLicenseStatus.ACTIVE,
              ],
            },
          },
          select: { id: true, providerLicenseId: true },
        });

        if (activeLicenses.length > 0) {
          await tx.offlineLicense.updateMany({
            where: { id: { in: activeLicenses.map((l) => l.id) } },
            data: {
              status: OfflineLicenseStatus.REVOCATION_PENDING,
              revokedAt: now,
              revokeReason: `Account permanently banned: ${reason}`,
            },
          });
        }

        const resolved = await tx.securityAlert.update({
          where: { id: alert.id },
          data: {
            status: SecurityAlertStatus.BANNED,
            adminId: actor.id,
            resolutionNote: reason,
            resolvedAt: now,
          },
        });

        await tx.adminAction.create({
          data: {
            alertId: alert.id,
            adminId: actor.id,
            action: AdminSecurityAction.PERMANENTLY_BAN,
            reason,
            beforeState: {
              alertStatus: alert.status,
              studentStatus: 'ACTIVE',
            },
            afterState: {
              alertStatus: SecurityAlertStatus.BANNED,
              studentStatus: UserStatus.BANNED,
              blockedBindingIds: bindingIds,
              revokedLicensesCount: activeLicenses.length,
            },
          },
        });

        await this.auditLogs.record(
          {
            actorId: actor.id,
            actorRoles: actor.roles,
            action: 'SECURITY_ALERT_PERMANENTLY_BAN',
            targetType: 'SECURITY_ALERT',
            targetId: alert.id,
            ipAddress: actor.ipAddress,
            requestId: actor.requestId,
            metadata: { studentId: alert.studentId, reason },
          },
          tx,
        );

        return {
          updatedAlert: resolved,
          blockedBindingIds: bindingIds,
          revokedLicenses: activeLicenses,
        };
      },
    );

    await this.redis.markUserRevoked(alert.studentId, 'BANNED');
    for (const bindingId of blockedBindingIds) {
      await this.redis.markDeviceRevoked(bindingId);
    }
    for (const lic of revokedLicenses) {
      if (lic.providerLicenseId) {
        await this.drmProvider.revokeLicense(lic.providerLicenseId).catch(() => undefined);
      }
    }

    const openAlertCount = await this.prisma.securityAlert.count({
      where: { status: SecurityAlertStatus.OPEN },
    });
    this.notifications.emitSecurityAlertResolved({
      alertId: updatedAlert.id,
      status: updatedAlert.status,
      action: AdminSecurityAction.PERMANENTLY_BAN,
      adminId: actor.id,
      openAlertCount,
      resolvedAt: updatedAlert.resolvedAt?.toISOString(),
    });

    return updatedAlert;
  }

  private async loadOpenAlertOrThrow(alertId: string) {
    const alert = await this.prisma.securityAlert.findUnique({ where: { id: alertId } });
    if (!alert) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    if (alert.status !== SecurityAlertStatus.OPEN) {
      throw new DomainException(ApiErrorCode.CONFLICT_ALERT_ALREADY_RESOLVED, HttpStatus.CONFLICT);
    }
    return alert;
  }
}
