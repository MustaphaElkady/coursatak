import { HttpStatus, Injectable } from '@nestjs/common';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { PrismaService } from '../../database/prisma.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { OwnershipService } from '../instructors/ownership.service';

@Injectable()
export class SubjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async list(actor: AuthenticatedUser) {
    const isAdmin = this.ownership.isAdmin(actor);
    return this.prisma.subject.findMany({
      where: isAdmin ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      include: {
        _count: { select: { courses: { where: { deletedAt: null, status: 'PUBLISHED' } } } },
      },
    });
  }

  async findByIdOrThrow(id: string) {
    const subject = await this.prisma.subject.findUnique({ where: { id } });
    if (!subject) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return subject;
  }

  async create(
    input: {
      nameAr: string;
      nameEn?: string;
      slug: string;
      descriptionAr?: string;
      descriptionEn?: string;
      sortOrder?: number;
    },
    actor: AuthenticatedUser,
  ) {
    const slug = input.slug.trim().toLowerCase();
    const existing = await this.prisma.subject.findUnique({ where: { slug } });
    if (existing) {
      throw new DomainException(ApiErrorCode.CONFLICT_RESOURCE, HttpStatus.CONFLICT, { slug });
    }

    return this.prisma.$transaction(async (tx) => {
      const subject = await tx.subject.create({
        data: {
          nameAr: input.nameAr.trim(),
          nameEn: input.nameEn?.trim() || null,
          slug,
          descriptionAr: input.descriptionAr?.trim() || null,
          descriptionEn: input.descriptionEn?.trim() || null,
          sortOrder: input.sortOrder ?? 0,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'SUBJECT_CREATED',
          targetType: 'SUBJECT',
          targetId: subject.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { slug },
        },
        tx,
      );

      return subject;
    });
  }

  async update(
    id: string,
    input: {
      nameAr?: string;
      nameEn?: string;
      descriptionAr?: string;
      descriptionEn?: string;
      isActive?: boolean;
      sortOrder?: number;
    },
  ) {
    await this.findByIdOrThrow(id);
    return this.prisma.subject.update({
      where: { id },
      data: {
        ...(input.nameAr ? { nameAr: input.nameAr.trim() } : {}),
        ...(input.nameEn !== undefined ? { nameEn: input.nameEn?.trim() || null } : {}),
        ...(input.descriptionAr !== undefined
          ? { descriptionAr: input.descriptionAr?.trim() || null }
          : {}),
        ...(input.descriptionEn !== undefined
          ? { descriptionEn: input.descriptionEn?.trim() || null }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
        ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
      },
    });
  }
}
