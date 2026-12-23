import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  DownloadStatus,
  EnrollmentStatus,
  OfflineLicenseStatus,
  Prisma,
  VideoAssetStatus,
} from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { generateUuidV7 } from '../../common/utils/uuid.util';
import { PrismaService } from '../../database/prisma.service';
import { DRM_PROVIDER_PORT, DrmProviderPort } from '../../integrations/drm-provider/drm-provider.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EntitlementVerificationService } from '../enrollments/entitlement-verification.service';
import { SettingsService } from '../settings/settings.service';
import { WatermarkBuilderService } from '../video/watermark-builder.service';

@Injectable()
export class OfflineLicensesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entitlement: EntitlementVerificationService,
    private readonly settingsService: SettingsService,
    private readonly watermarkBuilder: WatermarkBuilderService,
    private readonly auditLogs: AuditLogsService,
    @Inject(DRM_PROVIDER_PORT)
    private readonly drmProvider: DrmProviderPort,
  ) {}

  async requestOfflineLicense(
    lessonId: string,
    actor: AuthenticatedUser,
    appInstanceId?: string,
  ) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
      include: {
        section: { include: { course: true } },
        videoAsset: true,
      },
    });
    if (!lesson) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    // Enforce ALL 3 security gates + open alert check
    const { enrollment, deviceBinding } = await this.entitlement.verifyStudentCourseAccess({
      actor,
      courseId: lesson.section.courseId,
      appInstanceId,
      checkOpenSecurityAlerts: true,
    });

    if (!lesson.allowOfflineDownload) {
      throw new DomainException(ApiErrorCode.OFFLINE_DOWNLOAD_DISABLED, HttpStatus.FORBIDDEN);
    }

    if (!lesson.videoAsset || lesson.videoAsset.status !== VideoAssetStatus.READY) {
      throw new DomainException(ApiErrorCode.VIDEO_ASSET_NOT_READY, HttpStatus.CONFLICT);
    }

    const [student, policy] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: actor.id },
        select: {
          id: true,
          fullName: true,
          phone: true,
          studentProfile: { select: { studentCode: true } },
        },
      }),
      this.settingsService.getActiveSecurityPolicy(),
    ]);

    const rentalDays =
      lesson.section.course.offlineLicenseDaysOverride ?? policy.defaultOfflineLicenseDays;
    const now = Date.now();
    const policyExpiryMs = now + rentalDays * 24 * 60 * 60 * 1000;
    const effectiveExpiryMs = enrollment.expiresAt
      ? Math.min(policyExpiryMs, enrollment.expiresAt.getTime())
      : policyExpiryMs;

    if (effectiveExpiryMs <= now) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_EXPIRED, HttpStatus.FORBIDDEN);
    }

    const rentalDurationSeconds = Math.max(60, Math.floor((effectiveExpiryMs - now) / 1000));
    const expiresAt = new Date(effectiveExpiryMs);
    const licenseId = generateUuidV7();

    const watermark = this.watermarkBuilder.buildSignedWatermark({
      displayName: student.fullName,
      phone: student.phone,
      studentCode: student.studentProfile?.studentCode ?? student.id.slice(0, 8),
      sessionTag: `OFF-${licenseId.slice(-8).toUpperCase()}`,
      expiresAt,
      maskPhone: policy.maskWatermarkPhone,
    });

    const providerAuth = await this.drmProvider.issueOfflineLicenseAuth({
      providerAssetId: lesson.videoAsset.providerAssetId,
      studentId: student.id,
      deviceBindingId: deviceBinding.id,
      licenseId,
      rentalDurationSeconds,
      watermark,
    });

    const issuedAt = new Date();
    const { license, downloadRecord } = await this.prisma.$transaction(async (tx) => {
      const createdLicense = await tx.offlineLicense.create({
        data: {
          id: licenseId,
          studentId: student.id,
          lessonId: lesson.id,
          deviceBindingId: deviceBinding.id,
          videoAssetId: lesson.videoAsset!.id,
          provider: providerAuth.provider,
          providerLicenseId: providerAuth.providerLicenseId,
          status: OfflineLicenseStatus.ISSUED,
          watermarkPayload: watermark as unknown as Prisma.InputJsonValue,
          issuedAt,
          expiresAt: providerAuth.expiresAt,
        },
      });

      const createdDownload = await tx.downloadRecord.create({
        data: {
          studentId: student.id,
          lessonId: lesson.id,
          deviceBindingId: deviceBinding.id,
          offlineLicenseId: createdLicense.id,
          status: DownloadStatus.QUEUED,
        },
      });

      await this.auditLogs.record(
        {
          actorId: student.id,
          actorRoles: actor.roles,
          action: 'OFFLINE_LICENSE_ISSUED',
          targetType: 'OFFLINE_LICENSE',
          targetId: createdLicense.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            lessonId: lesson.id,
            deviceBindingId: deviceBinding.id,
            provider: providerAuth.provider,
            expiresAt: providerAuth.expiresAt.toISOString(),
          },
        },
        tx,
      );

      return { license: createdLicense, downloadRecord: createdDownload };
    });

    return {
      licenseId: license.id,
      downloadRecordId: downloadRecord.id,
      lessonId: lesson.id,
      mediaId: lesson.videoAsset.providerAssetId,
      status: license.status,
      provider: providerAuth.provider,
      providerPayload: providerAuth.providerPayload,
      expiresAt: providerAuth.expiresAt,
      watermark,
    };
  }

  async confirmDownload(
    licenseId: string,
    fileSizeBytes: number | undefined,
    actor: AuthenticatedUser,
    appInstanceId?: string,
  ) {
    const license = await this.prisma.offlineLicense.findUnique({
      where: { id: licenseId },
      include: { lesson: { include: { section: true } } },
    });
    if (!license || license.studentId !== actor.id) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    await this.entitlement.verifyStudentCourseAccess({
      actor,
      courseId: license.lesson.section.courseId,
      appInstanceId,
    });

    if (
      license.status === OfflineLicenseStatus.REVOKED ||
      license.status === OfflineLicenseStatus.REVOCATION_PENDING
    ) {
      throw new DomainException(ApiErrorCode.OFFLINE_LICENSE_REVOKED, HttpStatus.FORBIDDEN);
    }

    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.offlineLicense.update({
        where: { id: license.id },
        data: { status: OfflineLicenseStatus.ACTIVE, lastSyncedAt: now },
      });

      await tx.downloadRecord.updateMany({
        where: { offlineLicenseId: license.id },
        data: {
          status: DownloadStatus.COMPLETED,
          downloadedAt: now,
          ...(fileSizeBytes !== undefined ? { fileSizeBytes: BigInt(fileSizeBytes) } : {}),
        },
      });

      return updated;
    });
  }

  async renewLicense(licenseId: string, actor: AuthenticatedUser, appInstanceId?: string) {
    const license = await this.prisma.offlineLicense.findUnique({
      where: { id: licenseId },
      include: {
        lesson: { include: { section: { include: { course: true } } } },
        videoAsset: true,
      },
    });
    if (!license || license.studentId !== actor.id) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    if (
      license.status === OfflineLicenseStatus.REVOKED ||
      license.status === OfflineLicenseStatus.REVOCATION_PENDING
    ) {
      throw new DomainException(ApiErrorCode.OFFLINE_LICENSE_REVOKED, HttpStatus.FORBIDDEN);
    }

    // Full 3-gate revalidation required on renewal
    const { enrollment, deviceBinding } = await this.entitlement.verifyStudentCourseAccess({
      actor,
      courseId: license.lesson.section.courseId,
      appInstanceId,
      checkOpenSecurityAlerts: true,
    });

    if (license.deviceBindingId !== deviceBinding.id) {
      throw new DomainException(ApiErrorCode.DEVICE_NOT_BOUND, HttpStatus.FORBIDDEN);
    }

    const [student, policy] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: actor.id },
        select: {
          id: true,
          fullName: true,
          phone: true,
          studentProfile: { select: { studentCode: true } },
        },
      }),
      this.settingsService.getActiveSecurityPolicy(),
    ]);

    const rentalDays =
      license.lesson.section.course.offlineLicenseDaysOverride ?? policy.defaultOfflineLicenseDays;
    const now = Date.now();
    const policyExpiryMs = now + rentalDays * 24 * 60 * 60 * 1000;
    const effectiveExpiryMs = enrollment.expiresAt
      ? Math.min(policyExpiryMs, enrollment.expiresAt.getTime())
      : policyExpiryMs;

    if (effectiveExpiryMs <= now) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_EXPIRED, HttpStatus.FORBIDDEN);
    }

    const rentalDurationSeconds = Math.max(60, Math.floor((effectiveExpiryMs - now) / 1000));
    const expiresAt = new Date(effectiveExpiryMs);

    const watermark = this.watermarkBuilder.buildSignedWatermark({
      displayName: student.fullName,
      phone: student.phone,
      studentCode: student.studentProfile?.studentCode ?? student.id.slice(0, 8),
      sessionTag: `OFF-${license.id.slice(-8).toUpperCase()}`,
      expiresAt,
      maskPhone: policy.maskWatermarkPhone,
    });

    const providerAuth = await this.drmProvider.issueOfflineLicenseAuth({
      providerAssetId: license.videoAsset.providerAssetId,
      studentId: student.id,
      deviceBindingId: deviceBinding.id,
      licenseId: license.id,
      rentalDurationSeconds,
      watermark,
    });

    const updated = await this.prisma.offlineLicense.update({
      where: { id: license.id },
      data: {
        providerLicenseId: providerAuth.providerLicenseId,
        status: OfflineLicenseStatus.ACTIVE,
        expiresAt: providerAuth.expiresAt,
        watermarkPayload: watermark as unknown as Prisma.InputJsonValue,
        lastSyncedAt: new Date(),
      },
    });

    return {
      licenseId: updated.id,
      lessonId: updated.lessonId,
      mediaId: license.videoAsset.providerAssetId,
      status: updated.status,
      provider: providerAuth.provider,
      providerPayload: providerAuth.providerPayload,
      expiresAt: providerAuth.expiresAt,
      watermark,
    };
  }

  /**
   * Reconnect sync endpoint: mobile app sends its local license IDs upon regaining internet.
   * Server returns authoritative revocation/expiration states and transitions REVOCATION_PENDING -> REVOKED.
   */
  async syncOnReconnect(licenseIds: string[], actor: AuthenticatedUser) {
    const now = new Date();
    const licenses = await this.prisma.offlineLicense.findMany({
      where: {
        id: { in: licenseIds },
        studentId: actor.id,
      },
      include: {
        lesson: { include: { section: true } },
        videoAsset: { select: { provider: true, providerAssetId: true } },
      },
    });

    const results = [];
    for (const lic of licenses) {
      const enrollment = await this.prisma.enrollment.findFirst({
        where: {
          studentId: actor.id,
          courseId: lic.lesson.section.courseId,
          status: EnrollmentStatus.ACTIVE,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
        select: { id: true },
      });

      const deviceMismatch = actor.deviceBindingId !== lic.deviceBindingId;
      const shouldRevoke =
        lic.status === OfflineLicenseStatus.REVOCATION_PENDING ||
        lic.status === OfflineLicenseStatus.REVOKED ||
        !enrollment ||
        deviceMismatch;

      let effectiveStatus = lic.status;
      if (shouldRevoke) {
        effectiveStatus = OfflineLicenseStatus.REVOKED;
        if (lic.status !== OfflineLicenseStatus.REVOKED) {
          await this.prisma.offlineLicense.update({
            where: { id: lic.id },
            data: {
              status: OfflineLicenseStatus.REVOKED,
              revokedAt: lic.revokedAt ?? now,
              lastSyncedAt: now,
            },
          });
          await this.prisma.downloadRecord.updateMany({
            where: { offlineLicenseId: lic.id },
            data: { status: DownloadStatus.REVOKED },
          });
        }
      } else if (lic.expiresAt <= now) {
        effectiveStatus = OfflineLicenseStatus.EXPIRED;
        await this.prisma.offlineLicense.update({
          where: { id: lic.id },
          data: { status: OfflineLicenseStatus.EXPIRED, lastSyncedAt: now },
        });
      } else {
        await this.prisma.offlineLicense.update({
          where: { id: lic.id },
          data: { lastSyncedAt: now },
        });
      }

      results.push({
        licenseId: lic.id,
        lessonId: lic.lessonId,
        mediaId: lic.videoAsset.providerAssetId,
        status: effectiveStatus,
        mustDeleteLocalMedia:
          effectiveStatus === OfflineLicenseStatus.REVOKED ||
          effectiveStatus === OfflineLicenseStatus.EXPIRED,
        expiresAt: lic.expiresAt,
      });
    }

    return { syncedAt: now.toISOString(), licenses: results };
  }

  async listForStudent(actor: AuthenticatedUser) {
    return this.prisma.offlineLicense.findMany({
      where: {
        studentId: actor.id,
        ...(actor.deviceBindingId ? { deviceBindingId: actor.deviceBindingId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      include: {
        lesson: { select: { id: true, titleAr: true, titleEn: true, durationSeconds: true } },
        videoAsset: { select: { provider: true, providerAssetId: true } },
      },
    });
  }

  async listAll(query: {
    page?: number;
    limit?: number;
    studentId?: string;
    status?: OfflineLicenseStatus;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);
    const where: Prisma.OfflineLicenseWhereInput = {
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.offlineLicense.count({ where }),
      this.prisma.offlineLicense.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          student: { select: { id: true, fullName: true, phone: true } },
          lesson: { select: { id: true, titleAr: true } },
          deviceBinding: { select: { id: true, platform: true, deviceModel: true, status: true } },
        },
      }),
    ]);

    return { items, pagination: buildPageMeta(page, limit, total) };
  }

  async revokeByAdmin(licenseId: string, reason: string, actor: AuthenticatedUser) {
    const lic = await this.prisma.offlineLicense.findUnique({ where: { id: licenseId } });
    if (!lic) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const next = await tx.offlineLicense.update({
        where: { id: lic.id },
        data: {
          status: OfflineLicenseStatus.REVOCATION_PENDING,
          revokedAt: now,
          revokeReason: reason,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'OFFLINE_LICENSE_REVOKED',
          targetType: 'OFFLINE_LICENSE',
          targetId: lic.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { studentId: lic.studentId, lessonId: lic.lessonId, reason },
        },
        tx,
      );

      return next;
    });

    if (lic.providerLicenseId) {
      await this.drmProvider.revokeLicense(lic.providerLicenseId).catch(() => undefined);
    }

    return updated;
  }
}
