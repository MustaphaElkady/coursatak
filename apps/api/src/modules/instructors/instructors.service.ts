import { HttpStatus, Injectable } from '@nestjs/common';
import { EnrollmentStatus, InstructorStatus, RoleName, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { normalizePhone } from '@coursatak/validation';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { UsersService } from '../users/users.service';
import { OwnershipService } from './ownership.service';

export interface CreateInstructorInput {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  displayNameAr: string;
  displayNameEn?: string;
  bioAr?: string;
  bioEn?: string;
  specializationAr: string;
  specializationEn?: string;
}

@Injectable()
export class InstructorsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usersService: UsersService,
    private readonly ownership: OwnershipService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async list(actor: AuthenticatedUser) {
    const isAdmin = this.ownership.isAdmin(actor);
    return this.prisma.instructor.findMany({
      where: isAdmin ? {} : { status: InstructorStatus.ACTIVE },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, fullName: true, phone: true, email: true, status: true } },
        _count: { select: { courses: { where: { deletedAt: null } } } },
      },
    });
  }

  async findByIdOrThrow(id: string, actor: AuthenticatedUser) {
    const instructor = await this.prisma.instructor.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, fullName: true, status: true } },
        courses: {
          where: {
            deletedAt: null,
            ...(this.ownership.isAdmin(actor) || actor.instructorId === id
              ? {}
              : { status: 'PUBLISHED' }),
          },
          include: { subject: true, thumbnail: true },
        },
      },
    });
    if (!instructor) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return instructor;
  }

  async create(input: CreateInstructorInput, actor: AuthenticatedUser) {
    const phone = normalizePhone(input.phone);
    const email = input.email?.trim().toLowerCase() || null;
    await this.usersService.assertUniqueIdentifiers(phone, email);

    const instructorRole = await this.prisma.role.findUniqueOrThrow({
      where: { name: RoleName.INSTRUCTOR },
    });

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: input.fullName.trim(),
          phone,
          email,
          passwordHash,
          status: UserStatus.ACTIVE,
          approvedById: actor.id,
          approvedAt: new Date(),
          userRoles: { create: { roleId: instructorRole.id, assignedById: actor.id } },
        },
      });

      const instructor = await tx.instructor.create({
        data: {
          userId: user.id,
          displayNameAr: input.displayNameAr.trim(),
          displayNameEn: input.displayNameEn?.trim() || null,
          bioAr: input.bioAr?.trim() || null,
          bioEn: input.bioEn?.trim() || null,
          specializationAr: input.specializationAr.trim(),
          specializationEn: input.specializationEn?.trim() || null,
          status: InstructorStatus.ACTIVE,
        },
        include: {
          user: { select: { id: true, fullName: true, phone: true, email: true, status: true } },
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'INSTRUCTOR_CREATED',
          targetType: 'INSTRUCTOR',
          targetId: instructor.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { userId: user.id, displayNameAr: instructor.displayNameAr },
        },
        tx,
      );

      return instructor;
    });
  }

  async updateProfile(
    instructorId: string,
    input: {
      displayNameAr?: string;
      displayNameEn?: string;
      bioAr?: string;
      bioEn?: string;
      specializationAr?: string;
      specializationEn?: string;
      avatarStorageKey?: string;
    },
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageInstructorResources(actor, instructorId);
    return this.prisma.instructor.update({
      where: { id: instructorId },
      data: {
        ...(input.displayNameAr ? { displayNameAr: input.displayNameAr.trim() } : {}),
        ...(input.displayNameEn !== undefined ? { displayNameEn: input.displayNameEn?.trim() || null } : {}),
        ...(input.bioAr !== undefined ? { bioAr: input.bioAr?.trim() || null } : {}),
        ...(input.bioEn !== undefined ? { bioEn: input.bioEn?.trim() || null } : {}),
        ...(input.specializationAr ? { specializationAr: input.specializationAr.trim() } : {}),
        ...(input.specializationEn !== undefined
          ? { specializationEn: input.specializationEn?.trim() || null }
          : {}),
        ...(input.avatarStorageKey !== undefined ? { avatarStorageKey: input.avatarStorageKey } : {}),
      },
    });
  }

  async updateStatus(instructorId: string, status: InstructorStatus, actor: AuthenticatedUser) {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.instructor.update({
        where: { id: instructorId },
        data: { status },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'INSTRUCTOR_STATUS_UPDATED',
          targetType: 'INSTRUCTOR',
          targetId: instructorId,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { status },
        },
        tx,
      );

      return updated;
    });
  }

  async getMyOverview(actor: AuthenticatedUser) {
    const allowedInstructorIds = await this.ownership.resolveAllowedInstructorIdsForRead(actor);
    if (allowedInstructorIds !== 'ALL' && allowedInstructorIds.length === 0) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
    }

    const instructorFilter =
      allowedInstructorIds === 'ALL' ? {} : { instructorId: { in: allowedInstructorIds } };

    const [coursesCount, publishedCoursesCount, activeEnrollmentsCount, videoAssetsCount, courses] =
      await Promise.all([
        this.prisma.course.count({ where: { ...instructorFilter, deletedAt: null } }),
        this.prisma.course.count({
          where: { ...instructorFilter, status: 'PUBLISHED', deletedAt: null },
        }),
        this.prisma.enrollment.count({
          where: { status: EnrollmentStatus.ACTIVE, course: instructorFilter },
        }),
        this.prisma.videoAsset.count({ where: instructorFilter }),
        this.prisma.course.findMany({
          where: { ...instructorFilter, deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 10,
          select: {
            id: true,
            titleAr: true,
            titleEn: true,
            status: true,
            _count: {
              select: {
                sections: true,
                enrollments: { where: { status: EnrollmentStatus.ACTIVE } },
                materials: true,
              },
            },
          },
        }),
      ]);

    const totalLessonsCount = await this.prisma.lesson.count({
      where: { deletedAt: null, section: { course: { ...instructorFilter, deletedAt: null } } },
    });

    const completedLessonsCount = await this.prisma.lessonProgress.count({
      where: {
        completedAt: { not: null },
        lesson: { section: { course: { ...instructorFilter, deletedAt: null } } },
      },
    });

    return {
      coursesCount,
      publishedCoursesCount,
      activeEnrollmentsCount,
      videoAssetsCount,
      totalLessonsCount,
      completedLessonsCount,
      courseEngagement: courses.map((c) => ({
        courseId: c.id,
        titleAr: c.titleAr,
        titleEn: c.titleEn,
        status: c.status,
        sectionsCount: c._count.sections,
        activeEnrollmentsCount: c._count.enrollments,
        materialsCount: c._count.materials,
      })),
    };
  }

  async listAssistants(instructorId: string, actor: AuthenticatedUser) {
    await this.ownership.assertCanManageInstructorResources(actor, instructorId);
    return this.prisma.instructorAssistant.findMany({
      where: { instructorId },
      include: {
        assistantUser: { select: { id: true, fullName: true, phone: true, email: true, status: true } },
      },
    });
  }

  async delegateAssistant(
    instructorId: string,
    assistantUserId: string,
    permissions: AssistantPermission[],
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageInstructorResources(actor, instructorId);

    const assistantRole = await this.prisma.role.findUniqueOrThrow({
      where: { name: RoleName.ASSISTANT },
    });

    const targetUser = await this.prisma.user.findFirst({
      where: { id: assistantUserId, deletedAt: null },
    });
    if (!targetUser) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: { userId_roleId: { userId: assistantUserId, roleId: assistantRole.id } },
        update: {},
        create: { userId: assistantUserId, roleId: assistantRole.id, assignedById: actor.id },
      });

      const delegation = await tx.instructorAssistant.upsert({
        where: { instructorId_assistantUserId: { instructorId, assistantUserId } },
        update: { permissions, isActive: true, grantedById: actor.id },
        create: {
          instructorId,
          assistantUserId,
          permissions,
          isActive: true,
          grantedById: actor.id,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'ASSISTANT_DELEGATION_UPDATED',
          targetType: 'INSTRUCTOR_ASSISTANT',
          targetId: delegation.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { instructorId, assistantUserId, permissions },
        },
        tx,
      );

      return delegation;
    });
  }

  async revokeAssistant(instructorId: string, assistantUserId: string, actor: AuthenticatedUser) {
    await this.ownership.assertCanManageInstructorResources(actor, instructorId);
    await this.prisma.instructorAssistant.updateMany({
      where: { instructorId, assistantUserId },
      data: { isActive: false },
    });

    await this.auditLogs.record({
      actorId: actor.id,
      actorRoles: actor.roles,
      action: 'ASSISTANT_DELEGATION_REVOKED',
      targetType: 'INSTRUCTOR',
      targetId: instructorId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      metadata: { assistantUserId },
    });

    return { revoked: true };
  }
}
