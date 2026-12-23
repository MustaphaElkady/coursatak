import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { CourseStatus, Prisma, RoleName } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import {
  STORAGE_PROVIDER_PORT,
  StorageProviderPort,
} from '../../integrations/storage-provider/storage-provider.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { OwnershipService } from '../instructors/ownership.service';

@Injectable()
export class CoursesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    private readonly auditLogs: AuditLogsService,
    @Inject(STORAGE_PROVIDER_PORT)
    private readonly storage: StorageProviderPort,
  ) {}

  async list(
    query: {
      page?: number;
      limit?: number;
      subjectId?: string;
      instructorId?: string;
      status?: CourseStatus;
      search?: string;
      mineOnly?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);
    const search = query.search?.trim();
    const isAdmin = this.ownership.isAdmin(actor);
    const isStudent =
      actor.roles.includes(RoleName.STUDENT) && !actor.roles.some((r) => r !== RoleName.STUDENT);

    let instructorScopeFilter: Prisma.CourseWhereInput = {};
    if (!isAdmin && !isStudent && query.mineOnly !== false) {
      const allowed = await this.ownership.resolveAllowedInstructorIdsForRead(actor);
      if (allowed !== 'ALL') {
        instructorScopeFilter = { instructorId: { in: allowed } };
      }
    }

    const where: Prisma.CourseWhereInput = {
      deletedAt: null,
      ...(isStudent ? { status: CourseStatus.PUBLISHED } : {}),
      ...(!isStudent && query.status ? { status: query.status } : {}),
      ...(query.subjectId ? { subjectId: query.subjectId } : {}),
      ...(query.instructorId ? { instructorId: query.instructorId } : {}),
      ...instructorScopeFilter,
      ...(search
        ? {
            OR: [
              { titleAr: { contains: search, mode: 'insensitive' } },
              { titleEn: { contains: search, mode: 'insensitive' } },
              { descriptionAr: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, courses] = await Promise.all([
      this.prisma.course.count({ where }),
      this.prisma.course.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          subject: true,
          thumbnail: true,
          instructor: {
            select: {
              id: true,
              displayNameAr: true,
              displayNameEn: true,
              specializationAr: true,
            },
          },
          _count: { select: { sections: true, enrollments: { where: { status: 'ACTIVE' } } } },
          ...(isStudent
            ? {
                enrollments: {
                  where: { studentId: actor.id },
                  orderBy: { createdAt: 'desc' },
                  take: 1,
                  select: { id: true, status: true, expiresAt: true },
                },
              }
            : {}),
        },
      }),
    ]);

    return { items: courses, pagination: buildPageMeta(page, limit, total) };
  }

  async findByIdOrThrow(courseId: string, actor: AuthenticatedUser) {
    const course = await this.prisma.course.findFirst({
      where: { id: courseId, deletedAt: null },
      include: {
        subject: true,
        thumbnail: true,
        instructor: {
          select: {
            id: true,
            displayNameAr: true,
            displayNameEn: true,
            bioAr: true,
            specializationAr: true,
          },
        },
        sections: {
          orderBy: { position: 'asc' },
          include: {
            lessons: {
              where: { deletedAt: null },
              orderBy: { position: 'asc' },
              select: {
                id: true,
                titleAr: true,
                titleEn: true,
                descriptionAr: true,
                durationSeconds: true,
                position: true,
                isPublished: true,
                allowOfflineDownload: true,
                videoAssetId: true,
              },
            },
          },
        },
      },
    });

    if (!course) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    // Draft/archived courses are visible only to admins or the owning instructor/assistant
    if (course.status !== CourseStatus.PUBLISHED) {
      await this.ownership.assertCanManageInstructorResources(actor, course.instructorId);
    }

    const isStudent =
      actor.roles.includes(RoleName.STUDENT) && !actor.roles.some((r) => r !== RoleName.STUDENT);

    if (isStudent) {
      const enrollment = await this.prisma.enrollment.findFirst({
        where: { studentId: actor.id, courseId: course.id },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, expiresAt: true },
      });
      return { ...course, viewerEnrollment: enrollment };
    }

    return course;
  }

  async create(
    input: {
      instructorId?: string;
      subjectId: string;
      titleAr: string;
      titleEn?: string;
      slug: string;
      descriptionAr?: string;
      descriptionEn?: string;
      academicLevel?: string;
      priceAmount?: string;
      currency?: string;
      offlineLicenseDaysOverride?: number;
    },
    actor: AuthenticatedUser,
  ) {
    const isAdmin = this.ownership.isAdmin(actor);
    const instructorId = isAdmin ? input.instructorId ?? actor.instructorId : actor.instructorId;

    if (!instructorId) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST, {
        message: 'instructorId is required.',
      });
    }

    // Prevent instructor from creating a course under another instructor's ID
    if (!isAdmin && input.instructorId && input.instructorId !== actor.instructorId) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
    }

    const slug = input.slug.trim().toLowerCase();
    const existingSlug = await this.prisma.course.findUnique({ where: { slug } });
    if (existingSlug) {
      throw new DomainException(ApiErrorCode.CONFLICT_RESOURCE, HttpStatus.CONFLICT, { slug });
    }

    return this.prisma.$transaction(async (tx) => {
      const course = await tx.course.create({
        data: {
          instructorId,
          subjectId: input.subjectId,
          titleAr: input.titleAr.trim(),
          titleEn: input.titleEn?.trim() || null,
          slug,
          descriptionAr: input.descriptionAr?.trim() || null,
          descriptionEn: input.descriptionEn?.trim() || null,
          academicLevel: input.academicLevel?.trim() || null,
          priceAmount: new Prisma.Decimal(input.priceAmount ?? '0'),
          currency: input.currency ?? 'EGP',
          offlineLicenseDaysOverride: input.offlineLicenseDaysOverride ?? null,
          status: CourseStatus.DRAFT,
        },
        include: { subject: true, instructor: true },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'COURSE_CREATED',
          targetType: 'COURSE',
          targetId: course.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { instructorId, subjectId: input.subjectId, slug },
        },
        tx,
      );

      return course;
    });
  }

  async update(
    courseId: string,
    input: {
      subjectId?: string;
      titleAr?: string;
      titleEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      academicLevel?: string;
      priceAmount?: string;
      currency?: string;
      offlineLicenseDaysOverride?: number | null;
    },
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageCourse(actor, courseId);
    return this.prisma.course.update({
      where: { id: courseId },
      data: {
        ...(input.subjectId ? { subjectId: input.subjectId } : {}),
        ...(input.titleAr ? { titleAr: input.titleAr.trim() } : {}),
        ...(input.titleEn !== undefined ? { titleEn: input.titleEn?.trim() || null } : {}),
        ...(input.descriptionAr !== undefined
          ? { descriptionAr: input.descriptionAr?.trim() || null }
          : {}),
        ...(input.descriptionEn !== undefined
          ? { descriptionEn: input.descriptionEn?.trim() || null }
          : {}),
        ...(input.academicLevel !== undefined
          ? { academicLevel: input.academicLevel?.trim() || null }
          : {}),
        ...(input.priceAmount !== undefined
          ? { priceAmount: new Prisma.Decimal(input.priceAmount) }
          : {}),
        ...(input.currency ? { currency: input.currency } : {}),
        ...(input.offlineLicenseDaysOverride !== undefined
          ? { offlineLicenseDaysOverride: input.offlineLicenseDaysOverride }
          : {}),
      },
    });
  }

  async publish(courseId: string, actor: AuthenticatedUser) {
    await this.ownership.assertCanManageCourse(actor, courseId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.course.update({
        where: { id: courseId },
        data: { status: CourseStatus.PUBLISHED, publishedAt: new Date() },
      });
      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'COURSE_PUBLISHED',
          targetType: 'COURSE',
          targetId: courseId,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
        },
        tx,
      );
      return updated;
    });
  }

  async archive(courseId: string, actor: AuthenticatedUser) {
    await this.ownership.assertCanManageCourse(actor, courseId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.course.update({
        where: { id: courseId },
        data: { status: CourseStatus.ARCHIVED },
      });
      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'COURSE_ARCHIVED',
          targetType: 'COURSE',
          targetId: courseId,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
        },
        tx,
      );
      return updated;
    });
  }

  async softDelete(courseId: string, actor: AuthenticatedUser) {
    await this.ownership.assertCanManageCourse(actor, courseId);
    await this.prisma.course.update({
      where: { id: courseId },
      data: { deletedAt: new Date(), status: CourseStatus.ARCHIVED },
    });
    return { deleted: true };
  }

  async createThumbnailUploadUrl(
    courseId: string,
    fileName: string,
    contentType: string,
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageCourse(actor, courseId);
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(contentType)) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST, {
        allowed,
      });
    }
    return this.storage.createPresignedUploadUrl({
      keyPrefix: `courses/${courseId}/thumbnails`,
      fileName,
      contentType,
      maxBytes: 5 * 1024 * 1024,
    });
  }

  async registerThumbnail(
    courseId: string,
    input: { storageKey: string; mimeType: string; width?: number; height?: number },
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageCourse(actor, courseId);
    return this.prisma.courseThumbnail.upsert({
      where: { courseId },
      update: {
        storageKey: input.storageKey,
        mimeType: input.mimeType,
        width: input.width ?? null,
        height: input.height ?? null,
      },
      create: {
        courseId,
        storageKey: input.storageKey,
        mimeType: input.mimeType,
        width: input.width ?? null,
        height: input.height ?? null,
      },
    });
  }
}
