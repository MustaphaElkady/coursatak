import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';
import { EntitlementVerificationService } from '../enrollments/entitlement-verification.service';
import { OwnershipService } from '../instructors/ownership.service';

@Injectable()
export class LessonsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    private readonly entitlement: EntitlementVerificationService,
  ) {}

  async create(
    sectionId: string,
    input: {
      titleAr: string;
      titleEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      videoAssetId?: string;
      durationSeconds?: number;
      position?: number;
      isPublished?: boolean;
      allowOfflineDownload?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    const section = await this.prisma.courseSection.findUnique({ where: { id: sectionId } });
    if (!section) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const course = await this.ownership.assertCanManageCourse(
      actor,
      section.courseId,
      AssistantPermission.MANAGE_LESSONS,
    );

    if (input.videoAssetId) {
      const asset = await this.prisma.videoAsset.findUnique({ where: { id: input.videoAssetId } });
      if (!asset) {
        throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
      }
      if (!this.ownership.isAdmin(actor) && asset.instructorId !== course.instructorId) {
        throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
      }
    }

    const maxPos = await this.prisma.lesson.aggregate({
      where: { sectionId, deletedAt: null },
      _max: { position: true },
    });

    return this.prisma.lesson.create({
      data: {
        sectionId,
        titleAr: input.titleAr.trim(),
        titleEn: input.titleEn?.trim() || null,
        descriptionAr: input.descriptionAr?.trim() || null,
        descriptionEn: input.descriptionEn?.trim() || null,
        videoAssetId: input.videoAssetId ?? null,
        durationSeconds: input.durationSeconds ?? 0,
        position: input.position ?? (maxPos._max.position ?? -1) + 1,
        isPublished: input.isPublished ?? false,
        allowOfflineDownload: input.allowOfflineDownload ?? true,
      },
    });
  }

  async findDetail(lessonId: string, actor: AuthenticatedUser, appInstanceId?: string) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
      include: {
        section: { include: { course: true } },
        videoAsset: {
          select: { id: true, provider: true, status: true, durationSeconds: true },
        },
        materials: {
          select: {
            id: true,
            titleAr: true,
            titleEn: true,
            mimeType: true,
            fileSizeBytes: true,
            type: true,
            allowDownload: true,
          },
        },
      },
    });

    if (!lesson) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    if (this.entitlement.isStudentCaller(actor)) {
      await this.entitlement.verifyStudentCourseAccess({
        actor,
        courseId: lesson.section.courseId,
        appInstanceId,
      });

      const progress = await this.prisma.lessonProgress.findUnique({
        where: { studentId_lessonId: { studentId: actor.id, lessonId: lesson.id } },
      });

      return {
        ...lesson,
        materials: lesson.materials.map((m) => ({
          ...m,
          fileSizeBytes: m.fileSizeBytes.toString(),
        })),
        progress,
      };
    }

    await this.ownership.assertCanManageCourse(
      actor,
      lesson.section.courseId,
      AssistantPermission.MANAGE_LESSONS,
    );

    return {
      ...lesson,
      materials: lesson.materials.map((m) => ({
        ...m,
        fileSizeBytes: m.fileSizeBytes.toString(),
      })),
    };
  }

  async update(
    lessonId: string,
    input: {
      titleAr?: string;
      titleEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      videoAssetId?: string | null;
      durationSeconds?: number;
      position?: number;
      isPublished?: boolean;
      allowOfflineDownload?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
      include: { section: true },
    });
    if (!lesson) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const course = await this.ownership.assertCanManageCourse(
      actor,
      lesson.section.courseId,
      AssistantPermission.MANAGE_LESSONS,
    );

    if (input.videoAssetId) {
      const asset = await this.prisma.videoAsset.findUnique({ where: { id: input.videoAssetId } });
      if (!asset) {
        throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
      }
      if (!this.ownership.isAdmin(actor) && asset.instructorId !== course.instructorId) {
        throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
      }
    }

    return this.prisma.lesson.update({
      where: { id: lessonId },
      data: {
        ...(input.titleAr ? { titleAr: input.titleAr.trim() } : {}),
        ...(input.titleEn !== undefined ? { titleEn: input.titleEn?.trim() || null } : {}),
        ...(input.descriptionAr !== undefined
          ? { descriptionAr: input.descriptionAr?.trim() || null }
          : {}),
        ...(input.descriptionEn !== undefined
          ? { descriptionEn: input.descriptionEn?.trim() || null }
          : {}),
        ...(input.videoAssetId !== undefined ? { videoAssetId: input.videoAssetId } : {}),
        ...(input.durationSeconds !== undefined ? { durationSeconds: input.durationSeconds } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
        ...(input.isPublished !== undefined ? { isPublished: input.isPublished } : {}),
        ...(input.allowOfflineDownload !== undefined
          ? { allowOfflineDownload: input.allowOfflineDownload }
          : {}),
      },
    });
  }

  async reorder(sectionId: string, orderedLessonIds: string[], actor: AuthenticatedUser) {
    const section = await this.prisma.courseSection.findUnique({ where: { id: sectionId } });
    if (!section) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageCourse(
      actor,
      section.courseId,
      AssistantPermission.MANAGE_LESSONS,
    );

    await this.prisma.$transaction(
      orderedLessonIds.map((id, idx) =>
        this.prisma.lesson.updateMany({
          where: { id, sectionId, deletedAt: null },
          data: { position: idx },
        }),
      ),
    );

    return this.prisma.lesson.findMany({
      where: { sectionId, deletedAt: null },
      orderBy: { position: 'asc' },
    });
  }

  async softDelete(lessonId: string, actor: AuthenticatedUser) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
      include: { section: true },
    });
    if (!lesson) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageCourse(
      actor,
      lesson.section.courseId,
      AssistantPermission.MANAGE_LESSONS,
    );
    await this.prisma.lesson.update({ where: { id: lessonId }, data: { deletedAt: new Date() } });
    return { deleted: true };
  }

  async updateProgress(
    lessonId: string,
    input: { lastPositionSeconds: number; completionPercentage: number },
    actor: AuthenticatedUser,
    appInstanceId?: string,
  ) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
      include: { section: true },
    });
    if (!lesson) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    await this.entitlement.verifyStudentCourseAccess({
      actor,
      courseId: lesson.section.courseId,
      appInstanceId,
    });

    const completedAt = input.completionPercentage >= 90 ? new Date() : undefined;
    return this.prisma.lessonProgress.upsert({
      where: { studentId_lessonId: { studentId: actor.id, lessonId: lesson.id } },
      update: {
        lastPositionSeconds: input.lastPositionSeconds,
        completionPercentage: input.completionPercentage,
        ...(completedAt ? { completedAt } : {}),
      },
      create: {
        studentId: actor.id,
        lessonId: lesson.id,
        lastPositionSeconds: input.lastPositionSeconds,
        completionPercentage: input.completionPercentage,
        completedAt: completedAt ?? null,
      },
    });
  }
}
