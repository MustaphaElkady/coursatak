import { Injectable } from '@nestjs/common';
import { DeviceSecurityMode, Prisma, SecurityPolicy } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

export interface UpdateSecurityPolicyInput {
  deviceSecurityMode?: DeviceSecurityMode;
  deviceLimit?: number;
  defaultOfflineLicenseDays?: number;
  onlineAuthTtlSeconds?: number;
  requirePlatformAttestation?: boolean;
  blockPlaybackOnOpenAlert?: boolean;
  maskWatermarkPhone?: boolean;
}

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async getActiveSecurityPolicy(): Promise<SecurityPolicy> {
    const policy = await this.prisma.securityPolicy.findUnique({
      where: { name: 'default' },
    });
    if (policy) {
      return policy;
    }
    return this.prisma.securityPolicy.create({
      data: {
        name: 'default',
        deviceSecurityMode: DeviceSecurityMode.HOLD_FOR_ADMIN_APPROVAL,
        strictAutoBan: false,
        deviceLimit: 1,
        defaultOfflineLicenseDays: 7,
        onlineAuthTtlSeconds: 300,
        requirePlatformAttestation: true,
        blockPlaybackOnOpenAlert: true,
        maskWatermarkPhone: true,
      },
    });
  }

  async updateSecurityPolicy(
    input: UpdateSecurityPolicyInput,
    actor: AuthenticatedUser,
  ): Promise<SecurityPolicy> {
    const before = await this.getActiveSecurityPolicy();
    const nextMode = input.deviceSecurityMode ?? before.deviceSecurityMode;
    const strictAutoBan = nextMode === DeviceSecurityMode.STRICT_AUTO_BAN;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.securityPolicy.update({
        where: { id: before.id },
        data: {
          deviceSecurityMode: nextMode,
          strictAutoBan,
          ...(input.deviceLimit !== undefined ? { deviceLimit: input.deviceLimit } : {}),
          ...(input.defaultOfflineLicenseDays !== undefined
            ? { defaultOfflineLicenseDays: input.defaultOfflineLicenseDays }
            : {}),
          ...(input.onlineAuthTtlSeconds !== undefined
            ? { onlineAuthTtlSeconds: input.onlineAuthTtlSeconds }
            : {}),
          ...(input.requirePlatformAttestation !== undefined
            ? { requirePlatformAttestation: input.requirePlatformAttestation }
            : {}),
          ...(input.blockPlaybackOnOpenAlert !== undefined
            ? { blockPlaybackOnOpenAlert: input.blockPlaybackOnOpenAlert }
            : {}),
          ...(input.maskWatermarkPhone !== undefined
            ? { maskWatermarkPhone: input.maskWatermarkPhone }
            : {}),
          updatedById: actor.id,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'SECURITY_POLICY_UPDATED',
          targetType: 'SECURITY_POLICY',
          targetId: updated.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            before: {
              deviceSecurityMode: before.deviceSecurityMode,
              strictAutoBan: before.strictAutoBan,
              deviceLimit: before.deviceLimit,
              defaultOfflineLicenseDays: before.defaultOfflineLicenseDays,
              requirePlatformAttestation: before.requirePlatformAttestation,
              blockPlaybackOnOpenAlert: before.blockPlaybackOnOpenAlert,
              maskWatermarkPhone: before.maskWatermarkPhone,
            },
            after: {
              deviceSecurityMode: updated.deviceSecurityMode,
              strictAutoBan: updated.strictAutoBan,
              deviceLimit: updated.deviceLimit,
              defaultOfflineLicenseDays: updated.defaultOfflineLicenseDays,
              requirePlatformAttestation: updated.requirePlatformAttestation,
              blockPlaybackOnOpenAlert: updated.blockPlaybackOnOpenAlert,
              maskWatermarkPhone: updated.maskWatermarkPhone,
            },
          },
        },
        tx,
      );

      return updated;
    });
  }

  async listPlatformSettings() {
    return this.prisma.platformSetting.findMany({
      orderBy: { key: 'asc' },
    });
  }

  async upsertPlatformSetting(
    key: string,
    value: Prisma.InputJsonValue,
    description: string | undefined,
    actor: AuthenticatedUser,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.platformSetting.findUnique({ where: { key } });
      const updated = await tx.platformSetting.upsert({
        where: { key },
        update: {
          value,
          ...(description !== undefined ? { description } : {}),
          updatedById: actor.id,
        },
        create: {
          key,
          value,
          description: description ?? null,
          updatedById: actor.id,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'PLATFORM_SETTING_UPDATED',
          targetType: 'PLATFORM_SETTING',
          targetId: updated.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            key,
            before: existing?.value ?? null,
            after: value,
          },
        },
        tx,
      );

      return updated;
    });
  }
}
