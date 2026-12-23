import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { EnrollmentStatus, OfflineLicenseStatus } from '@prisma/client';
import { PrismaService } from '../database/prisma.service';

@Injectable()
export class EntitlementMaintenanceJob {
  private readonly logger = new Logger(EntitlementMaintenanceJob.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron(CronExpression.EVERY_10_MINUTES)
  async sweepExpiredEntitlements(): Promise<{
    expiredEnrollments: number;
    expiredLicenses: number;
    prunedTokens: number;
  }> {
    const now = new Date();

    const expiredEnrollments = await this.prisma.enrollment.findMany({
      where: {
        status: EnrollmentStatus.ACTIVE,
        expiresAt: { lte: now },
      },
      select: { id: true },
    });

    if (expiredEnrollments.length > 0) {
      const ids = expiredEnrollments.map((e) => e.id);
      await this.prisma.$transaction(async (tx) => {
        await tx.enrollment.updateMany({
          where: { id: { in: ids } },
          data: { status: EnrollmentStatus.EXPIRED },
        });
        await tx.enrollmentHistory.createMany({
          data: ids.map((enrollmentId) => ({
            enrollmentId,
            previousStatus: EnrollmentStatus.ACTIVE,
            newStatus: EnrollmentStatus.EXPIRED,
            changedById: null,
            reason: 'Enrollment expiration timestamp reached',
          })),
        });
      });
    }

    const expiredLicensesRes = await this.prisma.offlineLicense.updateMany({
      where: {
        status: {
          in: [
            OfflineLicenseStatus.ISSUED,
            OfflineLicenseStatus.DOWNLOADED,
            OfflineLicenseStatus.ACTIVE,
          ],
        },
        expiresAt: { lte: now },
      },
      data: { status: OfflineLicenseStatus.EXPIRED },
    });

    const staleCutoff = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const prunedTokensRes = await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: staleCutoff } },
    });

    if (expiredEnrollments.length > 0 || expiredLicensesRes.count > 0) {
      this.logger.log(
        `Entitlement sweep: expiredEnrollments=${expiredEnrollments.length}, expiredLicenses=${expiredLicensesRes.count}, prunedTokens=${prunedTokensRes.count}`,
      );
    }

    return {
      expiredEnrollments: expiredEnrollments.length,
      expiredLicenses: expiredLicensesRes.count,
      prunedTokens: prunedTokensRes.count,
    };
  }
}
