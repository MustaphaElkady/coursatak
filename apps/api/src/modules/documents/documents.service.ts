import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { CourseMaterialType } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';
import {
  STORAGE_PROVIDER_PORT,
  StorageProviderPort,
} from '../../integrations/storage-provider/storage-provider.port';
import { EntitlementVerificationService } from '../enrollments/entitlement-verification.service';
import { OwnershipService } from '../instructors/ownership.service';

@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    private readonly entitlement: EntitlementVerificationService,
    @Inject(STORAGE_PROVIDER_PORT)
    private readonly storage: StorageProviderPort,
  ) {}

  async createUploadUrl(
    courseId: string,
    fileName: string,
    contentType: string,
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageCourse(actor, courseId, AssistantPermission.MANAGE_MATERIALS);
    const allowed = ['application/pdf'];
    if (!allowed.includes(contentType)) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST, {
        allowed,
      });
    }
    return this.storage.createPresignedUploadUrl({
      keyPrefix: `courses/${courseId}/materials`,
      fileName,
      contentType,
      maxBytes: 50 * 1024 * 1024,
    });
  }

  async registerMaterial(
    courseId: string,
    input: {
      lessonId?: string;
      titleAr: string;
      titleEn?: string;
      fileKey: string;
      mimeType: string;
      fileSizeBytes: number;
      type?: CourseMaterialType;
      allowDownload?: boolean;
    },
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageCourse(actor, courseId, AssistantPermission.MANAGE_MATERIALS);
    const created = await this.prisma.courseMaterial.create({
      data: {
        courseId,
        lessonId: input.lessonId ?? null,
        titleAr: input.titleAr.trim(),
        titleEn: input.titleEn?.trim() || null,
        fileKey: input.fileKey,
        mimeType: input.mimeType,
        fileSizeBytes: BigInt(input.fileSizeBytes),
        type: input.type ?? CourseMaterialType.PDF_NOTES,
        allowDownload: input.allowDownload ?? true,
        uploadedById: actor.id,
      },
    });
    return { ...created, fileSizeBytes: created.fileSizeBytes.toString() };
  }

  async listForCourse(courseId: string, actor: AuthenticatedUser, appInstanceId?: string) {
    if (this.entitlement.isStudentCaller(actor)) {
      await this.entitlement.verifyStudentCourseAccess({ actor, courseId, appInstanceId });
    } else {
      await this.ownership.assertCanManageCourse(
        actor,
        courseId,
        AssistantPermission.MANAGE_MATERIALS,
      );
    }

    const items = await this.prisma.courseMaterial.findMany({
      where: { courseId },
      orderBy: { createdAt: 'desc' },
    });
    return items.map((m) => ({ ...m, fileSizeBytes: m.fileSizeBytes.toString() }));
  }

  async getSignedAccessUrl(materialId: string, actor: AuthenticatedUser, appInstanceId?: string) {
    const material = await this.prisma.courseMaterial.findUnique({ where: { id: materialId } });
    if (!material) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    if (this.entitlement.isStudentCaller(actor)) {
      await this.entitlement.verifyStudentCourseAccess({
        actor,
        courseId: material.courseId,
        appInstanceId,
      });
    } else {
      await this.ownership.assertCanManageCourse(
        actor,
        material.courseId,
        AssistantPermission.MANAGE_MATERIALS,
      );
    }

    const signed = await this.storage.createPresignedReadUrl({
      objectKey: material.fileKey,
      ttlSeconds: 300,
      downloadFilename: `${material.titleEn ?? material.id}.pdf`,
    });

    return {
      materialId: material.id,
      allowDownload: material.allowDownload,
      accessUrl: signed.downloadUrl,
      expiresAt: signed.expiresAt,
    };
  }

  async deleteMaterial(materialId: string, actor: AuthenticatedUser) {
    const material = await this.prisma.courseMaterial.findUnique({ where: { id: materialId } });
    if (!material) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageCourse(
      actor,
      material.courseId,
      AssistantPermission.MANAGE_MATERIALS,
    );
    await this.prisma.courseMaterial.delete({ where: { id: materialId } });
    await this.storage.deleteObject(material.fileKey);
    return { deleted: true };
  }
}
