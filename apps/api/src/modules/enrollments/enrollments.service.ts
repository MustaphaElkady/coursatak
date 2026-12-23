import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ApprovalDecision,
  EnrollmentStatus,
  NotificationType,
  OfflineLicenseStatus,
  Prisma,
  RoleName,
} from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import { DRM_PROVIDER_PORT, DrmProviderPort } from '../../integrations/drm-provider/drm-provider.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { OwnershipService } from '../instructors/ownership.service';
import { NotificationsService } from '../notifications/notifications.service';

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    private readonly auditLogs: AuditLogsService,
    private readonly notifications: NotificationsService,
    @Inject(DRM_PROVIDER_PORT)
    private readonly drmProvider: DrmProviderPort,
  ) {}

  async list(
    query: {
      page?: number;
      limit?: number;
      courseId?: string;
      studentId?: string;
      status?: EnrollmentStatus;
    },
    actor: AuthenticatedUser,
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);

    const allowedInstructors = await this.ownership.resolveAllowedInstructorIdsForRead(
      actor,
      AssistantPermission.VIEW_ENROLLMENTS,
    );

    if (allowedInstructors !== 'ALL' && allowedInstructors.length === 0) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
    }

    const where: Prisma.EnrollmentWhereInput = {
      ...(query.courseId ? { courseId: query.courseId } : {}),
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(allowedInstructors !== 'ALL'
        ? { course: { instructorId: { in: allowedInstructors } } }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.enrollment.count({ where }),
      this.prisma.enrollment.findMany({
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
              studentProfile: { select: { studentCode: true, university: true } },
            },
          },
          course: {
            select: {
              id: true,
              titleAr: true,
              titleEn: true,
              instructorId: true,
              instructor: { select: { displayNameAr: true } },
            },
          },
          approvals: { orderBy: { decidedAt: 'desc' }, take: 3 },
        },
      }),
    ]);

    return { items, pagination: buildPageMeta(page, limit, total) };
  }

  async listForStudent(studentId: string) {
    return this.prisma.enrollment.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: {
        course: {
          include: {
            subject: true,
            thumbnail: true,
            instructor: { select: { id: true, displayNameAr: true, displayNameEn: true } },
          },
        },
      },
    });
  }

  async createEnrollment(
    input: {
      studentId?: string;
      courseId: string;
      expiresAt?: string;
      paymentRecordId?: string;
      activateImmediately?: boolean;
      note?: string;
    },
    actor: AuthenticatedUser,
  ) {
    const isAdmin = this.ownership.isAdmin(actor);
    const targetStudentId = isAdmin && input.studentId ? input.studentId : actor.id;

    if (!isAdmin && targetStudentId !== actor.id) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_ROLE, HttpStatus.FORBIDDEN);
    }

    const [student, course] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: targetStudentId, deletedAt: null } }),
      this.prisma.course.findFirst({ where: { id: input.courseId, deletedAt: null } }),
    ]);

    if (!student || !course) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const existingOpen = await this.prisma.enrollment.findFirst({
      where: {
        studentId: targetStudentId,
        courseId: input.courseId,
        status: { in: [EnrollmentStatus.PENDING, EnrollmentStatus.ACTIVE] },
      },
    });
    if (existingOpen) {
      throw new DomainException(ApiErrorCode.CONFLICT_ACTIVE_ENROLLMENT_EXISTS, HttpStatus.CONFLICT);
    }

    const shouldActivate = isAdmin && input.activateImmediately !== false;
    const now = new Date();
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

    const { enrollment, notification } = await this.prisma.$transaction(async (tx) => {
      const created = await tx.enrollment.create({
        data: {
          studentId: targetStudentId,
          courseId: input.courseId,
          status: shouldActivate ? EnrollmentStatus.ACTIVE : EnrollmentStatus.PENDING,
          activatedAt: shouldActivate ? now : null,
          expiresAt,
        },
      });

      await tx.enrollmentHistory.create({
        data: {
          enrollmentId: created.id,
          previousStatus: null,
          newStatus: created.status,
          changedById: actor.id,
          reason: input.note ?? (shouldActivate ? 'Granted by admin' : 'Requested by student'),
        },
      });

      if (shouldActivate) {
        await tx.enrollmentApproval.create({
          data: {
            enrollmentId: created.id,
            adminId: actor.id,
            decision: ApprovalDecision.APPROVED,
            note: input.note ?? null,
          },
        });
      }

      if (input.paymentRecordId) {
        await tx.paymentRecord.updateMany({
          where: { id: input.paymentRecordId, studentId: targetStudentId },
          data: { enrollmentId: created.id, courseId: input.courseId },
        });
      }

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: shouldActivate ? 'ENROLLMENT_GRANTED' : 'ENROLLMENT_REQUESTED',
          targetType: 'ENROLLMENT',
          targetId: created.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            studentId: targetStudentId,
            courseId: input.courseId,
            expiresAt: expiresAt?.toISOString() ?? null,
          },
        },
        tx,
      );

      let notif = null;
      if (shouldActivate) {
        notif = await this.notifications.persist(
          {
            userId: targetStudentId,
            type: NotificationType.ENROLLMENT_APPROVED,
            titleAr: 'تم تفعيل اشتراكك في الكورس',
            titleEn: 'Course Enrollment Activated',
            bodyAr: `تم تفعيل اشتراكك في كورس "${course.titleAr}". يمكنك البدء بالمشاهدة الآن.`,
            bodyEn: `Your enrollment in "${course.titleEn ?? course.titleAr}" is now active.`,
            payload: { enrollmentId: created.id, courseId: course.id },
          },
          tx,
        );
      }

      return { enrollment: created, notification: notif };
    });

    if (notification) {
      await this.notifications.dispatchPersistedNotification(notification);
    }

    return enrollment;
  }

  async approve(
    enrollmentId: string,
    input: { expiresAt?: string; note?: string },
    actor: AuthenticatedUser,
  ) {
    const existing = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { course: true },
    });
    if (!existing) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const now = new Date();
    const expiresAt = input.expiresAt ? new Date(input.expiresAt) : existing.expiresAt;

    const { updated, notification } = await this.prisma.$transaction(async (tx) => {
      const next = await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          status: EnrollmentStatus.ACTIVE,
          activatedAt: now,
          expiresAt,
          revokedAt: null,
          revokeReason: null,
        },
      });

      await tx.enrollmentApproval.create({
        data: {
          enrollmentId: existing.id,
          adminId: actor.id,
          decision: ApprovalDecision.APPROVED,
          note: input.note ?? null,
        },
      });

      await tx.enrollmentHistory.create({
        data: {
          enrollmentId: existing.id,
          previousStatus: existing.status,
          newStatus: EnrollmentStatus.ACTIVE,
          changedById: actor.id,
          reason: input.note ?? 'Approved by admin',
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'ENROLLMENT_APPROVED',
          targetType: 'ENROLLMENT',
          targetId: existing.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            studentId: existing.studentId,
            courseId: existing.courseId,
            previousStatus: existing.status,
            expiresAt: expiresAt?.toISOString() ?? null,
          },
        },
        tx,
      );

      const notif = await this.notifications.persist(
        {
          userId: existing.studentId,
          type: NotificationType.ENROLLMENT_APPROVED,
          titleAr: 'تمت الموافقة على اشتراكك في الكورس',
          titleEn: 'Enrollment Approved',
          bodyAr: `تم تفعيل اشتراكك في "${existing.course.titleAr}".`,
          bodyEn: `Your enrollment in "${existing.course.titleEn ?? existing.course.titleAr}" has been approved.`,
          payload: { enrollmentId: existing.id, courseId: existing.courseId },
        },
        tx,
      );

      return { updated: next, notification: notif };
    });

    await this.notifications.dispatchPersistedNotification(notification);
    return updated;
  }

  async reject(enrollmentId: string, reason: string, actor: AuthenticatedUser) {
    const existing = await this.prisma.enrollment.findUnique({ where: { id: enrollmentId } });
    if (!existing) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.enrollment.update({
        where: { id: existing.id },
        data: { status: EnrollmentStatus.REJECTED, revokeReason: reason },
      });

      await tx.enrollmentApproval.create({
        data: {
          enrollmentId: existing.id,
          adminId: actor.id,
          decision: ApprovalDecision.REJECTED,
          note: reason,
        },
      });

      await tx.enrollmentHistory.create({
        data: {
          enrollmentId: existing.id,
          previousStatus: existing.status,
          newStatus: EnrollmentStatus.REJECTED,
          changedById: actor.id,
          reason,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'ENROLLMENT_REJECTED',
          targetType: 'ENROLLMENT',
          targetId: existing.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { studentId: existing.studentId, courseId: existing.courseId, reason },
        },
        tx,
      );

      return updated;
    });
  }

  async revoke(enrollmentId: string, reason: string, actor: AuthenticatedUser) {
    const existing = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: { course: true },
    });
    if (!existing) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const now = new Date();
    const { updated, revokedLicenses, notification } = await this.prisma.$transaction(async (tx) => {
      const next = await tx.enrollment.update({
        where: { id: existing.id },
        data: {
          status: EnrollmentStatus.REVOKED,
          revokedAt: now,
          revokeReason: reason,
        },
      });

      await tx.enrollmentApproval.create({
        data: {
          enrollmentId: existing.id,
          adminId: actor.id,
          decision: ApprovalDecision.REVOKED,
          note: reason,
        },
      });

      await tx.enrollmentHistory.create({
        data: {
          enrollmentId: existing.id,
          previousStatus: existing.status,
          newStatus: EnrollmentStatus.REVOKED,
          changedById: actor.id,
          reason,
        },
      });

      // Immediately terminate active playback sessions for this course
      await tx.playbackSession.updateMany({
        where: {
          studentId: existing.studentId,
          endedAt: null,
          lesson: { section: { courseId: existing.courseId } },
        },
        data: { endedAt: now, terminationReason: 'ENROLLMENT_REVOKED' },
      });

      // Transition offline licenses for this course to REVOCATION_PENDING
      const activeLicenses = await tx.offlineLicense.findMany({
        where: {
          studentId: existing.studentId,
          lesson: { section: { courseId: existing.courseId } },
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
            revokeReason: `Enrollment revoked: ${reason}`,
          },
        });
      }

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'ENROLLMENT_REVOKED',
          targetType: 'ENROLLMENT',
          targetId: existing.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            studentId: existing.studentId,
            courseId: existing.courseId,
            reason,
            revokedOfflineLicensesCount: activeLicenses.length,
          },
        },
        tx,
      );

      const notif = await this.notifications.persist(
        {
          userId: existing.studentId,
          type: NotificationType.ENROLLMENT_REVOKED,
          titleAr: 'تم إلغاء اشتراكك في الكورس',
          titleEn: 'Enrollment Revoked',
          bodyAr: `تم إلغاء اشتراكك في "${existing.course.titleAr}".`,
          bodyEn: `Your enrollment in "${existing.course.titleEn ?? existing.course.titleAr}" was revoked.`,
          payload: { enrollmentId: existing.id, courseId: existing.courseId },
        },
        tx,
      );

      return { updated: next, revokedLicenses: activeLicenses, notification: notif };
    });

    for (const lic of revokedLicenses) {
      if (lic.providerLicenseId) {
        await this.drmProvider.revokeLicense(lic.providerLicenseId).catch(() => undefined);
      }
    }

    await this.notifications.dispatchPersistedNotification(notification, 'HIGH');
    return updated;
  }

  async updateExpiry(
    enrollmentId: string,
    expiresAt: string | null,
    reason: string,
    actor: AuthenticatedUser,
  ) {
    const existing = await this.prisma.enrollment.findUnique({ where: { id: enrollmentId } });
    if (!existing) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const nextExpiry = expiresAt ? new Date(expiresAt) : null;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.enrollment.update({
        where: { id: existing.id },
        data: { expiresAt: nextExpiry },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'ENROLLMENT_EXPIRY_UPDATED',
          targetType: 'ENROLLMENT',
          targetId: existing.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            previousExpiresAt: existing.expiresAt?.toISOString() ?? null,
            newExpiresAt: nextExpiry?.toISOString() ?? null,
            reason,
          },
        },
        tx,
      );

      return updated;
    });
  }

  async getHistory(enrollmentId: string) {
    const exists = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      select: { id: true },
    });
    if (!exists) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return this.prisma.enrollmentHistory.findMany({
      where: { enrollmentId },
      orderBy: { createdAt: 'desc' },
      include: { changedBy: { select: { id: true, fullName: true } } },
    });
  }
}
