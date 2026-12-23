import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AttestationStatus,
  DeviceBinding,
  DeviceBindingStatus,
  DevicePlatform,
  DeviceSecurityMode,
  OfflineLicenseStatus,
  Prisma,
  SecurityAlertEventType,
  SecurityAlertStatus,
  UserStatus,
} from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import {
  computeDeviceSignalHash,
  verifyAsymmetricSignature,
} from '../../common/utils/crypto.util';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import {
  ATTESTATION_VERIFIER_PORT,
  AttestationVerifierPort,
} from '../../integrations/attestation/attestation-verifier.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../settings/settings.service';
import { DeviceRiskClassifier } from './device-risk.classifier';

export interface LoginDeviceContextInput {
  appInstanceId: string;
  publicKey: string;
  platform: DevicePlatform;
  deviceManufacturer?: string;
  deviceModel: string;
  osVersion: string;
  vendorSignal?: string;
  attestationToken?: string;
  challengeId: string;
  signature: string;
  countryCode?: string;
}

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly config: AppConfigService,
    private readonly settingsService: SettingsService,
    private readonly auditLogs: AuditLogsService,
    private readonly notifications: NotificationsService,
    private readonly riskClassifier: DeviceRiskClassifier,
    @Inject(ATTESTATION_VERIFIER_PORT)
    private readonly attestationVerifier: AttestationVerifierPort,
  ) {}

  async verifyAndBindOnStudentLogin(params: {
    student: {
      id: string;
      fullName: string;
      studentProfile: { studentCode: string } | null;
    };
    identifier: string;
    ipAddress: string;
    requestId: string;
    device: LoginDeviceContextInput;
  }): Promise<DeviceBinding> {
    const { student, identifier, ipAddress, requestId, device } = params;

    // 1. Validate and consume one-time login challenge nonce from Redis
    const nonce = await this.redis.consumeChallenge(device.challengeId);
    if (!nonce) {
      throw new DomainException(ApiErrorCode.DEVICE_CHALLENGE_INVALID, HttpStatus.FORBIDDEN);
    }

    // 2. Verify cryptographic installation key proof of possession
    const canonicalPayload = `${device.challengeId}:${nonce}:${device.appInstanceId}:${identifier}`;
    const signatureValid = verifyAsymmetricSignature(
      device.publicKey,
      canonicalPayload,
      device.signature,
    );

    // 3. Verify Android Play Integrity / Apple App Attest
    const attestation = await this.attestationVerifier.verify({
      platform: device.platform,
      attestationToken: device.attestationToken,
      challengeNonce: nonce,
      appInstanceId: device.appInstanceId,
    });

    const policy = await this.settingsService.getActiveSecurityPolicy();
    const deviceIdHash = computeDeviceSignalHash(this.config.get('DEVICE_SIGNAL_PEPPER'), {
      platform: device.platform,
      deviceManufacturer: device.deviceManufacturer,
      deviceModel: device.deviceModel,
      vendorSignal: device.vendorSignal,
    });

    const existingActiveBinding = await this.prisma.deviceBinding.findFirst({
      where: { studentId: student.id, status: DeviceBindingStatus.ACTIVE },
    });

    // Reject failed proof or failed platform attestation before allowing any bind or login
    if (!signatureValid) {
      await this.recordIntegrityIncident({
        student,
        existingActiveBinding,
        device,
        deviceIdHash,
        attestationStatus: attestation.status,
        ipAddress,
        requestId,
        reason: 'Cryptographic signature verification failed',
      });
      throw new DomainException(ApiErrorCode.DEVICE_SIGNATURE_INVALID, HttpStatus.FORBIDDEN);
    }

    if (
      attestation.status === AttestationStatus.FAILED ||
      (policy.requirePlatformAttestation &&
        attestation.status === AttestationStatus.UNVERIFIED &&
        this.config.isProduction)
    ) {
      await this.recordIntegrityIncident({
        student,
        existingActiveBinding,
        device,
        deviceIdHash,
        attestationStatus: attestation.status,
        ipAddress,
        requestId,
        reason: `Platform attestation verdict: ${attestation.status}`,
      });
      throw new DomainException(ApiErrorCode.DEVICE_ATTESTATION_FAILED, HttpStatus.FORBIDDEN);
    }

    // Case A: First verified binding (no ACTIVE binding currently exists)
    if (!existingActiveBinding) {
      const priorBlockedOrRevokedSameInstance = await this.prisma.deviceBinding.findUnique({
        where: {
          studentId_appInstanceId: {
            studentId: student.id,
            appInstanceId: device.appInstanceId,
          },
        },
      });

      if (priorBlockedOrRevokedSameInstance?.status === DeviceBindingStatus.BLOCKED) {
        throw new DomainException(ApiErrorCode.DEVICE_BLOCKED, HttpStatus.FORBIDDEN);
      }

      try {
        const bound = await this.prisma.$transaction(async (tx) => {
          const binding = priorBlockedOrRevokedSameInstance
            ? await tx.deviceBinding.update({
                where: { id: priorBlockedOrRevokedSameInstance.id },
                data: {
                  deviceIdHash,
                  publicKey: device.publicKey,
                  platform: device.platform,
                  deviceManufacturer: device.deviceManufacturer ?? null,
                  deviceModel: device.deviceModel,
                  osVersion: device.osVersion,
                  attestationStatus: attestation.status,
                  attestationProvider: attestation.provider,
                  attestationMetadata: attestation.metadata as Prisma.InputJsonValue,
                  status: DeviceBindingStatus.ACTIVE,
                  revokedAt: null,
                  revokeReason: null,
                  lastSeenAt: new Date(),
                  lastIpAddress: ipAddress,
                },
              })
            : await tx.deviceBinding.create({
                data: {
                  studentId: student.id,
                  deviceIdHash,
                  appInstanceId: device.appInstanceId,
                  publicKey: device.publicKey,
                  platform: device.platform,
                  deviceManufacturer: device.deviceManufacturer ?? null,
                  deviceModel: device.deviceModel,
                  osVersion: device.osVersion,
                  attestationStatus: attestation.status,
                  attestationProvider: attestation.provider,
                  attestationMetadata: attestation.metadata as Prisma.InputJsonValue,
                  status: DeviceBindingStatus.ACTIVE,
                  lastIpAddress: ipAddress,
                },
              });

          await this.auditLogs.record(
            {
              actorId: student.id,
              actorRoles: ['STUDENT'],
              action: 'DEVICE_BOUND',
              targetType: 'DEVICE_BINDING',
              targetId: binding.id,
              ipAddress,
              requestId,
              metadata: {
                platform: device.platform,
                deviceModel: device.deviceModel,
                osVersion: device.osVersion,
                attestationStatus: attestation.status,
              },
            },
            tx,
          );

          return binding;
        });

        return bound;
      } catch (err: unknown) {
        // Concurrent first-login race caught by partial unique index device_bindings_one_active_per_student_uidx
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new DomainException(ApiErrorCode.DEVICE_UNRECOGNIZED_HOLD, HttpStatus.FORBIDDEN);
        }
        throw err;
      }
    }

    // Case B: Returning login on the already-bound verified installation
    if (
      existingActiveBinding.appInstanceId === device.appInstanceId &&
      existingActiveBinding.publicKey === device.publicKey
    ) {
      return this.prisma.deviceBinding.update({
        where: { id: existingActiveBinding.id },
        data: {
          osVersion: device.osVersion,
          attestationStatus: attestation.status,
          attestationProvider: attestation.provider,
          attestationMetadata: attestation.metadata as Prisma.InputJsonValue,
          lastSeenAt: new Date(),
          lastIpAddress: ipAddress,
        },
      });
    }

    // Case C: Unrecognized installation attempt while an ACTIVE binding exists
    const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);
    const activeSessionCount = await this.prisma.playbackSession.count({
      where: {
        studentId: student.id,
        deviceBindingId: existingActiveBinding.id,
        endedAt: null,
        lastHeartbeatAt: { gte: tenMinutesAgo },
      },
    });

    const risk = this.riskClassifier.evaluate({
      existingBinding: existingActiveBinding,
      attempted: {
        appInstanceId: device.appInstanceId,
        publicKey: device.publicKey,
        deviceIdHash,
        platform: device.platform,
        deviceManufacturer: device.deviceManufacturer ?? null,
        deviceModel: device.deviceModel,
        osVersion: device.osVersion,
        ipAddress,
        countryCode: device.countryCode ?? null,
      },
      attestationStatus: attestation.status,
      signatureValid,
      hasConcurrentActiveSession: activeSessionCount > 0,
    });

    const now = new Date();
    const isStrictAutoBan = policy.deviceSecurityMode === DeviceSecurityMode.STRICT_AUTO_BAN;

    const alert = await this.prisma.$transaction(async (tx) => {
      const createdAlert = await tx.securityAlert.create({
        data: {
          studentId: student.id,
          existingBindingId: existingActiveBinding.id,
          attemptedAppInstanceId: device.appInstanceId,
          attemptedDeviceFingerprint: deviceIdHash,
          attemptedPublicKey: device.publicKey,
          platform: device.platform,
          deviceManufacturer: device.deviceManufacturer ?? null,
          deviceModel: device.deviceModel,
          osVersion: device.osVersion,
          ipAddress,
          countryCode: device.countryCode ?? null,
          attestationStatus: attestation.status,
          eventType: risk.eventType,
          riskScore: risk.riskScore,
          riskSignals: {
            ...risk.signals,
            classification: risk.classification,
            policyMode: policy.deviceSecurityMode,
          } as Prisma.InputJsonValue,
          status: isStrictAutoBan ? SecurityAlertStatus.BANNED : SecurityAlertStatus.OPEN,
          ...(isStrictAutoBan
            ? {
                resolvedAt: now,
                resolutionNote:
                  'Automatically banned under platform STRICT_AUTO_BAN device security policy.',
              }
            : {}),
        },
      });

      if (isStrictAutoBan) {
        await tx.user.update({
          where: { id: student.id },
          data: {
            status: UserStatus.BANNED,
            statusReason: 'Auto-banned due to unrecognized device login under STRICT_AUTO_BAN policy.',
          },
        });
        await tx.refreshToken.updateMany({
          where: { userId: student.id, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'STRICT_AUTO_BAN' },
        });
        await tx.deviceBinding.updateMany({
          where: { studentId: student.id, status: DeviceBindingStatus.ACTIVE },
          data: { status: DeviceBindingStatus.BLOCKED, revokedAt: now, revokeReason: 'STRICT_AUTO_BAN' },
        });
        await tx.playbackSession.updateMany({
          where: { studentId: student.id, endedAt: null },
          data: { endedAt: now, terminationReason: 'STRICT_AUTO_BAN' },
        });
        await tx.offlineLicense.updateMany({
          where: {
            studentId: student.id,
            status: {
              in: [
                OfflineLicenseStatus.ISSUED,
                OfflineLicenseStatus.DOWNLOADED,
                OfflineLicenseStatus.ACTIVE,
              ],
            },
          },
          data: {
            status: OfflineLicenseStatus.REVOCATION_PENDING,
            revokedAt: now,
            revokeReason: 'STRICT_AUTO_BAN',
          },
        });
      }

      await this.auditLogs.record(
        {
          actorId: student.id,
          actorRoles: ['STUDENT'],
          action: isStrictAutoBan ? 'DEVICE_STRICT_AUTO_BAN' : 'SECURITY_ALERT_CREATED',
          targetType: 'SECURITY_ALERT',
          targetId: createdAlert.id,
          ipAddress,
          requestId,
          metadata: {
            eventType: risk.eventType,
            riskScore: risk.riskScore,
            classification: risk.classification,
            existingBindingId: existingActiveBinding.id,
            attemptedAppInstanceId: device.appInstanceId,
            policyMode: policy.deviceSecurityMode,
          },
        },
        tx,
      );

      return createdAlert;
    });

    if (isStrictAutoBan) {
      await this.redis.markUserRevoked(student.id, 'BANNED');
      await this.redis.markDeviceRevoked(existingActiveBinding.id);
    }

    const openAlertCount = await this.prisma.securityAlert.count({
      where: { status: SecurityAlertStatus.OPEN },
    });

    // Persist-before-dispatch: alert is committed in Postgres before dispatching realtime/BullMQ job
    await this.notifications.notifyAdminsOfSecurityAlert({
      alertId: alert.id,
      studentId: student.id,
      studentName: student.fullName,
      studentCode: student.studentProfile?.studentCode ?? null,
      eventType: alert.eventType,
      riskScore: alert.riskScore,
      deviceModel: alert.deviceModel,
      platform: alert.platform,
      ipAddress: alert.ipAddress,
      status: alert.status,
      openAlertCount,
      createdAt: alert.createdAt.toISOString(),
    });

    if (isStrictAutoBan) {
      throw new DomainException(ApiErrorCode.DEVICE_AUTO_BANNED, HttpStatus.FORBIDDEN, {
        alertId: alert.id,
        eventType: alert.eventType,
        riskScore: alert.riskScore,
      });
    }

    throw new DomainException(ApiErrorCode.DEVICE_UNRECOGNIZED_HOLD, HttpStatus.FORBIDDEN, {
      alertId: alert.id,
      eventType: alert.eventType,
      riskScore: alert.riskScore,
      classification: risk.classification,
    });
  }

  async getMyDevices(studentId: string) {
    return this.prisma.deviceBinding.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        platform: true,
        deviceManufacturer: true,
        deviceModel: true,
        osVersion: true,
        attestationStatus: true,
        status: true,
        firstBoundAt: true,
        lastSeenAt: true,
        revokedAt: true,
      },
    });
  }

  async list(query: {
    page?: number;
    limit?: number;
    studentId?: string;
    status?: DeviceBindingStatus;
    platform?: DevicePlatform;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);
    const where: Prisma.DeviceBindingWhereInput = {
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.platform ? { platform: query.platform } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.deviceBinding.count({ where }),
      this.prisma.deviceBinding.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              status: true,
              studentProfile: { select: { studentCode: true } },
            },
          },
        },
      }),
    ]);

    return { items, pagination: buildPageMeta(page, limit, total) };
  }

  async findByIdOrThrow(id: string) {
    const binding = await this.prisma.deviceBinding.findUnique({
      where: { id },
      include: {
        student: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            status: true,
            studentProfile: true,
          },
        },
      },
    });
    if (!binding) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return binding;
  }

  async revokeBinding(bindingId: string, reason: string, actor: AuthenticatedUser) {
    const binding = await this.prisma.deviceBinding.findUnique({ where: { id: bindingId } });
    if (!binding) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const revoked = await tx.deviceBinding.update({
        where: { id: binding.id },
        data: {
          status: DeviceBindingStatus.REVOKED,
          revokedAt: now,
          revokedById: actor.id,
          revokeReason: reason,
        },
      });

      await tx.refreshToken.updateMany({
        where: { deviceBindingId: binding.id, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'ADMIN_DEVICE_REVOKED' },
      });

      await tx.playbackSession.updateMany({
        where: { deviceBindingId: binding.id, endedAt: null },
        data: { endedAt: now, terminationReason: 'ADMIN_DEVICE_REVOKED' },
      });

      await tx.offlineLicense.updateMany({
        where: {
          deviceBindingId: binding.id,
          status: {
            in: [
              OfflineLicenseStatus.ISSUED,
              OfflineLicenseStatus.DOWNLOADED,
              OfflineLicenseStatus.ACTIVE,
            ],
          },
        },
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
          action: 'DEVICE_BINDING_REVOKED',
          targetType: 'DEVICE_BINDING',
          targetId: binding.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { studentId: binding.studentId, reason },
        },
        tx,
      );

      return revoked;
    });

    await this.redis.markDeviceRevoked(binding.id);
    return updated;
  }

  private async recordIntegrityIncident(params: {
    student: {
      id: string;
      fullName: string;
      studentProfile: { studentCode: string } | null;
    };
    existingActiveBinding: DeviceBinding | null;
    device: LoginDeviceContextInput;
    deviceIdHash: string;
    attestationStatus: AttestationStatus;
    ipAddress: string;
    requestId: string;
    reason: string;
  }) {
    const alert = await this.prisma.$transaction(async (tx) => {
      const created = await tx.securityAlert.create({
        data: {
          studentId: params.student.id,
          existingBindingId: params.existingActiveBinding?.id ?? null,
          attemptedAppInstanceId: params.device.appInstanceId,
          attemptedDeviceFingerprint: params.deviceIdHash,
          attemptedPublicKey: params.device.publicKey,
          platform: params.device.platform,
          deviceManufacturer: params.device.deviceManufacturer ?? null,
          deviceModel: params.device.deviceModel,
          osVersion: params.device.osVersion,
          ipAddress: params.ipAddress,
          countryCode: params.device.countryCode ?? null,
          attestationStatus: params.attestationStatus,
          eventType: SecurityAlertEventType.INTEGRITY_FAILURE,
          riskScore: 95,
          riskSignals: { reason: params.reason },
          status: SecurityAlertStatus.OPEN,
        },
      });

      await this.auditLogs.record(
        {
          actorId: params.student.id,
          actorRoles: ['STUDENT'],
          action: 'DEVICE_INTEGRITY_FAILURE',
          targetType: 'SECURITY_ALERT',
          targetId: created.id,
          ipAddress: params.ipAddress,
          requestId: params.requestId,
          metadata: { reason: params.reason, attestationStatus: params.attestationStatus },
        },
        tx,
      );

      return created;
    });

    const openAlertCount = await this.prisma.securityAlert.count({
      where: { status: SecurityAlertStatus.OPEN },
    });

    await this.notifications.notifyAdminsOfSecurityAlert({
      alertId: alert.id,
      studentId: params.student.id,
      studentName: params.student.fullName,
      studentCode: params.student.studentProfile?.studentCode ?? null,
      eventType: alert.eventType,
      riskScore: alert.riskScore,
      deviceModel: alert.deviceModel,
      platform: alert.platform,
      ipAddress: alert.ipAddress,
      status: alert.status,
      openAlertCount,
      createdAt: alert.createdAt.toISOString(),
    });
  }
}
