import { HttpStatus, Injectable } from '@nestjs/common';
import {
  ApprovalDecision,
  EnrollmentStatus,
  InstructorStatus,
  NotificationType,
  PaymentVerificationStatus,
  RoleName,
  SecurityAlertStatus,
  UserStatus,
} from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { NotificationsService } from '../notifications/notifications.service';

export interface ApproveStudentCourseGrant {
  courseId: string;
  expiresAt?: string;
  paymentRecordId?: string;
  note?: string;
}

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auditLogs: AuditLogsService,
    private readonly notifications: NotificationsService,
  ) {}

  async listPendingStudents(page = 1, limit = 20) {
    const safePage = Math.max(1, page);
    const safeLimit = clampLimit(limit);
    const where = {
      deletedAt: null,
      status: UserStatus.PENDING,
      userRoles: { some: { role: { name: RoleName.STUDENT } } },
    };

    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          createdAt: true,
          studentProfile: true,
          paymentRecords: {
            orderBy: { createdAt: 'desc' },
            include: { course: { select: { id: true, titleAr: true, titleEn: true } } },
          },
          enrollments: {
            include: { course: { select: { id: true, titleAr: true, titleEn: true } } },
          },
        },
      }),
    ]);

    return { items, pagination: buildPageMeta(safePage, safeLimit, total) };
  }

  /**
   * Approves a PENDING student account.
   * Crucially, approving a student NEVER automatically unlocks all platform courses:
   * only courses explicitly provided in `enrollments` are activated.
   */
  async approveStudent(
    studentId: string,
    input: {
      note?: string;
      enrollments?: ApproveStudentCourseGrant[];
    },
    actor: AuthenticatedUser,
  ) {
    const student = await this.prisma.user.findFirst({
      where: {
        id: studentId,
        deletedAt: null,
        userRoles: { some: { role: { name: RoleName.STUDENT } } },
      },
    });
    if (!student) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const now = new Date();
    const { updatedUser, createdEnrollments, notification } = await this.prisma.$transaction(
      async (tx) => {
        const activated = await tx.user.update({
          where: { id: student.id },
          data: {
            status: UserStatus.ACTIVE,
            statusReason: input.note ?? null,
            approvedById: actor.id,
            approvedAt: now,
          },
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            status: true,
            approvedAt: true,
          },
        });

        const grantedEnrollments = [];
        for (const grant of input.enrollments ?? []) {
          const course = await tx.course.findFirst({
            where: { id: grant.courseId, deletedAt: null },
          });
          if (!course) {
            throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND, {
              courseId: grant.courseId,
            });
          }

          const existing = await tx.enrollment.findFirst({
            where: {
              studentId: student.id,
              courseId: grant.courseId,
              status: { in: [EnrollmentStatus.PENDING, EnrollmentStatus.ACTIVE] },
            },
          });

          const expiresAt = grant.expiresAt ? new Date(grant.expiresAt) : null;
          const enrollment = existing
            ? await tx.enrollment.update({
                where: { id: existing.id },
                data: {
                  status: EnrollmentStatus.ACTIVE,
                  activatedAt: now,
                  expiresAt,
                },
              })
            : await tx.enrollment.create({
                data: {
                  studentId: student.id,
                  courseId: grant.courseId,
                  status: EnrollmentStatus.ACTIVE,
                  activatedAt: now,
                  expiresAt,
                },
              });

          await tx.enrollmentApproval.create({
            data: {
              enrollmentId: enrollment.id,
              adminId: actor.id,
              decision: ApprovalDecision.APPROVED,
              note: grant.note ?? input.note ?? 'Approved during account activation',
            },
          });

          await tx.enrollmentHistory.create({
            data: {
              enrollmentId: enrollment.id,
              previousStatus: existing?.status ?? null,
              newStatus: EnrollmentStatus.ACTIVE,
              changedById: actor.id,
              reason: grant.note ?? input.note ?? 'Approved during account activation',
            },
          });

          if (grant.paymentRecordId) {
            await tx.paymentRecord.updateMany({
              where: { id: grant.paymentRecordId, studentId: student.id },
              data: {
                enrollmentId: enrollment.id,
                courseId: grant.courseId,
                verificationStatus: PaymentVerificationStatus.VERIFIED,
                verifiedById: actor.id,
                verifiedAt: now,
              },
            });
          }

          grantedEnrollments.push(enrollment);
        }

        await this.auditLogs.record(
          {
            actorId: actor.id,
            actorRoles: actor.roles,
            action: 'STUDENT_ACCOUNT_APPROVED',
            targetType: 'USER',
            targetId: student.id,
            ipAddress: actor.ipAddress,
            requestId: actor.requestId,
            metadata: {
              previousStatus: student.status,
              assignedCourseIds: grantedEnrollments.map((e) => e.courseId),
              note: input.note ?? null,
            },
          },
          tx,
        );

        const notif = await this.notifications.persist(
          {
            userId: student.id,
            type: NotificationType.ACCOUNT_APPROVED,
            titleAr: 'تمت الموافقة على حسابك',
            titleEn: 'Account Approved',
            bodyAr: 'تم تفعيل حسابك بنجاح. يمكنك الآن تسجيل الدخول والوصول إلى كورساتك المفعلة.',
            bodyEn: 'Your account has been activated. You can now sign in and access your enrolled courses.',
            payload: { assignedCourseIds: grantedEnrollments.map((e) => e.courseId) },
          },
          tx,
        );

        return {
          updatedUser: activated,
          createdEnrollments: grantedEnrollments,
          notification: notif,
        };
      },
    );

    await this.redis.clearUserRevoked(student.id);
    await this.notifications.dispatchPersistedNotification(notification, 'HIGH');

    return {
      student: updatedUser,
      enrollments: createdEnrollments,
    };
  }

  async rejectStudent(studentId: string, reason: string, actor: AuthenticatedUser) {
    const student = await this.prisma.user.findFirst({
      where: {
        id: studentId,
        deletedAt: null,
        userRoles: { some: { role: { name: RoleName.STUDENT } } },
      },
    });
    if (!student) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const { updatedUser, notification } = await this.prisma.$transaction(async (tx) => {
      const rejected = await tx.user.update({
        where: { id: student.id },
        data: {
          status: UserStatus.REJECTED,
          statusReason: reason,
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          status: true,
          statusReason: true,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'STUDENT_ACCOUNT_REJECTED',
          targetType: 'USER',
          targetId: student.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { previousStatus: student.status, reason },
        },
        tx,
      );

      const notif = await this.notifications.persist(
        {
          userId: student.id,
          type: NotificationType.ACCOUNT_REJECTED,
          titleAr: 'تم رفض طلب تفعيل الحساب',
          titleEn: 'Account Registration Rejected',
          bodyAr: `تعذر تفعيل حسابك: ${reason}`,
          bodyEn: `Your registration could not be approved: ${reason}`,
          payload: { reason },
        },
        tx,
      );

      return { updatedUser: rejected, notification: notif };
    });

    await this.notifications.dispatchPersistedNotification(notification);
    return updatedUser;
  }

  async getAdminOverview() {
    const now = new Date();
    const fourteenDaysAgo = new Date(now.getTime() - 13 * 24 * 60 * 60 * 1000);
    fourteenDaysAgo.setUTCHours(0, 0, 0, 0);

    const [
      totalStudents,
      pendingStudents,
      activeEnrollments,
      activeInstructors,
      totalCourses,
      totalVideoAssets,
      readyVideoAssets,
      openSecurityAlerts,
      recentRegistrations,
      recentSecurityIncidents,
      recentEnrollmentsForTrend,
    ] = await Promise.all([
      this.prisma.user.count({
        where: { deletedAt: null, userRoles: { some: { role: { name: RoleName.STUDENT } } } },
      }),
      this.prisma.user.count({
        where: {
          deletedAt: null,
          status: UserStatus.PENDING,
          userRoles: { some: { role: { name: RoleName.STUDENT } } },
        },
      }),
      this.prisma.enrollment.count({
        where: {
          status: EnrollmentStatus.ACTIVE,
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        },
      }),
      this.prisma.instructor.count({ where: { status: InstructorStatus.ACTIVE } }),
      this.prisma.course.count({ where: { deletedAt: null } }),
      this.prisma.videoAsset.count(),
      this.prisma.videoAsset.count({ where: { status: 'READY' } }),
      this.prisma.securityAlert.count({ where: { status: SecurityAlertStatus.OPEN } }),
      this.prisma.user.findMany({
        where: { deletedAt: null, userRoles: { some: { role: { name: RoleName.STUDENT } } } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          fullName: true,
          phone: true,
          status: true,
          createdAt: true,
          studentProfile: { select: { studentCode: true, university: true } },
        },
      }),
      this.prisma.securityAlert.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              studentProfile: { select: { studentCode: true } },
            },
          },
        },
      }),
      this.prisma.enrollment.findMany({
        where: { createdAt: { gte: fourteenDaysAgo } },
        select: { createdAt: true, status: true },
      }),
    ]);

    const trendMap = new Map<string, { date: string; total: number; active: number }>();
    for (let i = 0; i < 14; i++) {
      const d = new Date(fourteenDaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
      const key = d.toISOString().slice(0, 10);
      trendMap.set(key, { date: key, total: 0, active: 0 });
    }
    for (const row of recentEnrollmentsForTrend) {
      const key = row.createdAt.toISOString().slice(0, 10);
      const bucket = trendMap.get(key);
      if (bucket) {
        bucket.total += 1;
        if (row.status === EnrollmentStatus.ACTIVE) {
          bucket.active += 1;
        }
      }
    }

    return {
      kpis: {
        totalStudents,
        pendingStudents,
        activeEnrollments,
        activeInstructors,
        totalCourses,
        totalVideoAssets,
        readyVideoAssets,
        openSecurityAlerts,
      },
      enrollmentTrends: Array.from(trendMap.values()),
      recentRegistrations,
      recentSecurityIncidents,
    };
  }
}
