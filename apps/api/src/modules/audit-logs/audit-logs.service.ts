import { Injectable } from '@nestjs/common';
import { Prisma, RoleName } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { buildCursorMeta, clampLimit, decodeCursor } from '../../common/utils/pagination.util';

export interface CreateAuditLogInput {
  actorId?: string | null;
  actorRoles?: Array<RoleName | string>;
  action: string;
  targetType: string;
  targetId?: string | null;
  ipAddress?: string | null;
  requestId?: string | null;
  metadata?: Prisma.InputJsonValue;
}

export interface QueryAuditLogsInput {
  cursor?: string;
  limit?: number;
  actorId?: string;
  action?: string;
  targetType?: string;
  targetId?: string;
  from?: string;
  to?: string;
}

/**
 * Strictly append-only security and administrative audit trail.
 * Exposes ONLY create and read operations; never mutates or deletes historical records.
 */
@Injectable()
export class AuditLogsService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    input: CreateAuditLogInput,
    tx?: Prisma.TransactionClient,
  ) {
    const db = tx ?? this.prisma;
    return db.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorRoles: input.actorRoles?.map(String) ?? [],
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        ipAddress: input.ipAddress ?? null,
        requestId: input.requestId ?? null,
        metadata: input.metadata ?? {},
      },
    });
  }

  async findCursorPaginated(query: QueryAuditLogsInput) {
    const limit = clampLimit(query.limit);
    const decoded = decodeCursor(query.cursor);

    const where: Prisma.AuditLogWhereInput = {
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.action ? { action: query.action } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.targetId ? { targetId: query.targetId } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
      ...(decoded
        ? {
            OR: [
              { createdAt: { lt: decoded.createdAt } },
              { createdAt: decoded.createdAt, id: { lt: decoded.id } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: {
        actor: {
          select: { id: true, fullName: true, phone: true, email: true },
        },
      },
    });

    return buildCursorMeta(rows, limit);
  }
}
