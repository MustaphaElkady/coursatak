import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';
import { OwnershipService } from '../instructors/ownership.service';

@Injectable()
export class SectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
  ) {}

  async create(
    courseId: string,
    input: { titleAr: string; titleEn?: string; position?: number },
    actor: AuthenticatedUser,
  ) {
    await this.ownership.assertCanManageCourse(actor, courseId, AssistantPermission.MANAGE_SECTIONS);
    const maxPos = await this.prisma.courseSection.aggregate({
      where: { courseId },
      _max: { position: true },
    });
    const position = input.position ?? (maxPos._max.position ?? -1) + 1;

    return this.prisma.courseSection.create({
      data: {
        courseId,
        titleAr: input.titleAr.trim(),
        titleEn: input.titleEn?.trim() || null,
        position,
      },
    });
  }

  async update(
    sectionId: string,
    input: { titleAr?: string; titleEn?: string; position?: number },
    actor: AuthenticatedUser,
  ) {
    const section = await this.prisma.courseSection.findUnique({ where: { id: sectionId } });
    if (!section) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageCourse(
      actor,
      section.courseId,
      AssistantPermission.MANAGE_SECTIONS,
    );

    return this.prisma.courseSection.update({
      where: { id: sectionId },
      data: {
        ...(input.titleAr ? { titleAr: input.titleAr.trim() } : {}),
        ...(input.titleEn !== undefined ? { titleEn: input.titleEn?.trim() || null } : {}),
        ...(input.position !== undefined ? { position: input.position } : {}),
      },
    });
  }

  async reorder(courseId: string, orderedSectionIds: string[], actor: AuthenticatedUser) {
    await this.ownership.assertCanManageCourse(actor, courseId, AssistantPermission.MANAGE_SECTIONS);
    await this.prisma.$transaction(
      orderedSectionIds.map((id, idx) =>
        this.prisma.courseSection.updateMany({
          where: { id, courseId },
          data: { position: idx },
        }),
      ),
    );
    return this.prisma.courseSection.findMany({
      where: { courseId },
      orderBy: { position: 'asc' },
    });
  }

  async remove(sectionId: string, actor: AuthenticatedUser) {
    const section = await this.prisma.courseSection.findUnique({ where: { id: sectionId } });
    if (!section) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageCourse(
      actor,
      section.courseId,
      AssistantPermission.MANAGE_SECTIONS,
    );
    await this.prisma.courseSection.delete({ where: { id: sectionId } });
    return { deleted: true };
  }
}
