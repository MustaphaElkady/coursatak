import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DeviceBinding,
  DeviceBindingStatus,
  Enrollment,
  EnrollmentStatus,
  RoleName,
  SecurityAlertStatus,
  UserStatus,
} from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { mapInactiveStatusToException } from '../../common/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';
import { SettingsService } from '../settings/settings.service';

export interface VerifiedStudentEntitlement {
  enrollment: Enrollment;
  deviceBinding: DeviceBinding;
}

/**
 * Authoritative Three-Gate Security Verification Engine:
 *   Gate 1: Active authenticated student account
 *   Gate 2: Active, unexpired course-specific enrollment
 *   Gate 3: Active bound mobile device matching installation identity + no blocking open security alert
 */
@Injectable()
export class EntitlementVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settingsService: SettingsService,
  ) {}

  async verifyStudentCourseAccess(params: {
    actor: AuthenticatedUser;
    courseId: string;
    appInstanceId?: string;
    checkOpenSecurityAlerts?: boolean;
  }): Promise<VerifiedStudentEntitlement> {
    const { actor, courseId, appInstanceId, checkOpenSecurityAlerts = false } = params;

    // Gate 1: Account status (authoritative DB check)
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { id: true, status: true, deletedAt: true },
    });
    if (!user || user.deletedAt !== null) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }
    if (user.status !== UserStatus.ACTIVE) {
      throw mapInactiveStatusToException(user.status);
    }

    // Gate 2: Course-specific enrollment check
    const latestEnrollment = await this.prisma.enrollment.findFirst({
      where: { studentId: actor.id, courseId },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestEnrollment) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_REQUIRED, HttpStatus.FORBIDDEN);
    }

    const now = new Date();
    if (latestEnrollment.status === EnrollmentStatus.PENDING) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_PENDING, HttpStatus.FORBIDDEN);
    }
    if (latestEnrollment.status === EnrollmentStatus.REVOKED) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_REVOKED, HttpStatus.FORBIDDEN);
    }
    if (latestEnrollment.status === EnrollmentStatus.REJECTED) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_REJECTED, HttpStatus.FORBIDDEN);
    }
    if (
      latestEnrollment.status === EnrollmentStatus.EXPIRED ||
      (latestEnrollment.expiresAt !== null && latestEnrollment.expiresAt <= now)
    ) {
      throw new DomainException(ApiErrorCode.ENROLLMENT_EXPIRED, HttpStatus.FORBIDDEN);
    }

    // Gate 3: Active bound device check
    if (!actor.deviceBindingId || !appInstanceId) {
      throw new DomainException(ApiErrorCode.DEVICE_NOT_BOUND, HttpStatus.FORBIDDEN);
    }

    const binding = await this.prisma.deviceBinding.findUnique({
      where: { id: actor.deviceBindingId },
    });

    if (!binding || binding.studentId !== actor.id || binding.appInstanceId !== appInstanceId) {
      throw new DomainException(ApiErrorCode.DEVICE_NOT_BOUND, HttpStatus.FORBIDDEN);
    }
    if (binding.status === DeviceBindingStatus.REVOKED) {
      throw new DomainException(ApiErrorCode.DEVICE_REVOKED, HttpStatus.FORBIDDEN);
    }
    if (binding.status === DeviceBindingStatus.BLOCKED) {
      throw new DomainException(ApiErrorCode.DEVICE_BLOCKED, HttpStatus.FORBIDDEN);
    }

    if (checkOpenSecurityAlerts) {
      const policy = await this.settingsService.getActiveSecurityPolicy();
      if (policy.blockPlaybackOnOpenAlert) {
        const openAlert = await this.prisma.securityAlert.findFirst({
          where: { studentId: actor.id, status: SecurityAlertStatus.OPEN },
          select: { id: true },
        });
        if (openAlert) {
          throw new DomainException(
            ApiErrorCode.VIDEO_PLAYBACK_BLOCKED_OPEN_ALERT,
            HttpStatus.FORBIDDEN,
            { alertId: openAlert.id },
          );
        }
      }
    }

    return {
      enrollment: latestEnrollment,
      deviceBinding: binding,
    };
  }

  isStudentCaller(actor: AuthenticatedUser): boolean {
    return actor.roles.includes(RoleName.STUDENT) && !actor.roles.some((r) => r !== RoleName.STUDENT);
  }
}
