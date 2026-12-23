import { HttpStatus, Injectable } from '@nestjs/common';
import { EnrollmentStatus, Prisma, RoleName, UserStatus } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class StudentsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: {
    page?: number;
    limit?: number;
    status?: UserStatus;
    university?: string;
    courseId?: string;
    search?: string;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);
    const search = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      userRoles: { some: { role: { name: RoleName.STUDENT } } },
      ...(query.status ? { status: query.status } : {}),
      ...(query.university
        ? { studentProfile: { university: { contains: query.university, mode: 'insensitive' } } }
        : {}),
      ...(query.courseId
        ? { enrollments: { some: { courseId: query.courseId } } }
        : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
              { email: { contains: search, mode: 'insensitive' } },
              { studentProfile: { studentCode: { contains: search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };

    const [total, students] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          statusReason: true,
          approvedAt: true,
          lastLoginAt: true,
          createdAt: true,
          studentProfile: true,
          deviceBindings: {
            where: { status: 'ACTIVE' },
            select: {
              id: true,
              platform: true,
              deviceModel: true,
              osVersion: true,
              attestationStatus: true,
              status: true,
              lastSeenAt: true,
            },
          },
          _count: {
            select: {
              enrollments: { where: { status: EnrollmentStatus.ACTIVE } },
              securityAlerts: { where: { status: 'OPEN' } },
            },
          },
        },
      }),
    ]);

    return {
      items: students,
      pagination: buildPageMeta(page, limit, total),
    };
  }

  async getDetailedProfile(studentId: string, actor: AuthenticatedUser) {
    const isAdmin =
      actor.roles.includes(RoleName.SUPER_ADMIN) || actor.roles.includes(RoleName.ADMIN);

    if (!isAdmin && actor.roles.includes(RoleName.INSTRUCTOR) && actor.instructorId) {
      // Instructor may only inspect a student enrolled in at least one of their own courses
      const enrolledInOwn = await this.prisma.enrollment.findFirst({
        where: {
          studentId,
          course: { instructorId: actor.instructorId },
        },
        select: { id: true },
      });
      if (!enrolledInOwn) {
        throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
      }

      const limited = await this.prisma.user.findFirst({
        where: { id: studentId, deletedAt: null },
        select: {
          id: true,
          fullName: true,
          status: true,
          studentProfile: {
            select: { studentCode: true, university: true, faculty: true, academicYear: true },
          },
          enrollments: {
            where: { course: { instructorId: actor.instructorId } },
            include: { course: { select: { id: true, titleAr: true, titleEn: true } } },
          },
        },
      });
      if (!limited) {
        throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
      }
      return limited;
    }

    const student = await this.prisma.user.findFirst({
      where: {
        id: studentId,
        deletedAt: null,
        userRoles: { some: { role: { name: RoleName.STUDENT } } },
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        status: true,
        statusReason: true,
        approvedAt: true,
        lastLoginAt: true,
        createdAt: true,
        studentProfile: true,
        enrollments: {
          orderBy: { createdAt: 'desc' },
          include: {
            course: {
              select: {
                id: true,
                titleAr: true,
                titleEn: true,
                instructor: { select: { id: true, displayNameAr: true } },
              },
            },
            approvals: { orderBy: { decidedAt: 'desc' } },
          },
        },
        paymentRecords: { orderBy: { createdAt: 'desc' } },
        deviceBindings: { orderBy: { createdAt: 'desc' } },
        securityAlerts: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { adminActions: { orderBy: { createdAt: 'desc' } } },
        },
      },
    });

    if (!student) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return student;
  }

  async getMyOverview(studentId: string) {
    const now = new Date();
    const [profile, activeEnrollments, recentProgress, unreadNotificationsCount, activeDevice] =
      await Promise.all([
        this.prisma.user.findUniqueOrThrow({
          where: { id: studentId },
          select: {
            id: true,
            fullName: true,
            phone: true,
            email: true,
            status: true,
            studentProfile: true,
          },
        }),
        this.prisma.enrollment.findMany({
          where: {
            studentId,
            status: EnrollmentStatus.ACTIVE,
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
          include: {
            course: {
              include: {
                subject: true,
                thumbnail: true,
                instructor: {
                  select: { id: true, displayNameAr: true, displayNameEn: true },
                },
              },
            },
          },
        }),
        this.prisma.lessonProgress.findMany({
          where: { studentId },
          orderBy: { updatedAt: 'desc' },
          take: 5,
          include: {
            lesson: {
              select: {
                id: true,
                titleAr: true,
                titleEn: true,
                durationSeconds: true,
                section: { select: { courseId: true, titleAr: true } },
              },
            },
          },
        }),
        this.prisma.notification.count({
          where: { userId: studentId, readAt: null },
        }),
        this.prisma.deviceBinding.findFirst({
          where: { studentId, status: 'ACTIVE' },
          select: {
            id: true,
            platform: true,
            deviceModel: true,
            osVersion: true,
            attestationStatus: true,
            firstBoundAt: true,
            lastSeenAt: true,
          },
        }),
      ]);

    return {
      student: profile,
      activeEnrollments,
      recentProgress,
      unreadNotificationsCount,
      activeDevice,
    };
  }

  async updateOwnProfile(
    studentId: string,
    input: { fullName?: string; university?: string; faculty?: string; academicYear?: string },
  ) {
    return this.prisma.$transaction(async (tx) => {
      if (input.fullName) {
        await tx.user.update({
          where: { id: studentId },
          data: { fullName: input.fullName.trim() },
        });
      }
      if (input.university || input.faculty !== undefined || input.academicYear) {
        await tx.studentProfile.update({
          where: { userId: studentId },
          data: {
            ...(input.university ? { university: input.university.trim() } : {}),
            ...(input.faculty !== undefined ? { faculty: input.faculty?.trim() || null } : {}),
            ...(input.academicYear ? { academicYear: input.academicYear.trim() } : {}),
          },
        });
      }
      return tx.user.findUniqueOrThrow({
        where: { id: studentId },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          studentProfile: true,
        },
      });
    });
  }
}
