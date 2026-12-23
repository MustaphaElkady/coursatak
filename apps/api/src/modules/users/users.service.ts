import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, RoleName, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { normalizePhone } from '@coursatak/validation';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

export interface CreateStaffUserInput {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  roles: RoleName[];
}

export interface UpdateUserStatusInput {
  status: UserStatus;
  reason: string;
}

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly auditLogs: AuditLogsService,
  ) {}

  async list(query: {
    page?: number;
    limit?: number;
    role?: RoleName;
    status?: UserStatus;
    search?: string;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);
    const search = query.search?.trim();

    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
      ...(query.role ? { userRoles: { some: { role: { name: query.role } } } } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
              { email: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: this.safeUserSelect(),
      }),
    ]);

    return {
      items: users.map((u) => this.formatSafeUser(u)),
      pagination: buildPageMeta(page, limit, total),
    };
  }

  async findByIdOrThrow(id: string) {
    const user = await this.prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: this.safeUserSelect(),
    });
    if (!user) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return this.formatSafeUser(user);
  }

  async createStaffUser(input: CreateStaffUserInput, actor: AuthenticatedUser) {
    const phone = normalizePhone(input.phone);
    const email = input.email?.trim().toLowerCase() || null;

    await this.assertUniqueIdentifiers(phone, email);

    const roleRecords = await this.prisma.role.findMany({
      where: { name: { in: input.roles } },
    });
    if (roleRecords.length !== input.roles.length) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST, {
        message: 'One or more specified roles do not exist.',
      });
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: input.fullName.trim(),
          phone,
          email,
          passwordHash,
          status: UserStatus.ACTIVE,
          approvedById: actor.id,
          approvedAt: new Date(),
          userRoles: {
            create: roleRecords.map((r) => ({ roleId: r.id, assignedById: actor.id })),
          },
        },
        select: this.safeUserSelect(),
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'STAFF_USER_CREATED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { roles: input.roles, phone, email },
        },
        tx,
      );

      return user;
    });

    return this.formatSafeUser(created);
  }

  async updateStatus(
    targetUserId: string,
    input: UpdateUserStatusInput,
    actor: AuthenticatedUser,
  ) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });

    if (!target) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const targetRoles = target.userRoles.map((ur) => ur.role.name);
    const isSuperAdmin = actor.roles.includes(RoleName.SUPER_ADMIN);

    if (
      (targetRoles.includes(RoleName.SUPER_ADMIN) || targetRoles.includes(RoleName.ADMIN)) &&
      !isSuperAdmin
    ) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_ROLE, HttpStatus.FORBIDDEN);
    }

    // Only SUPER_ADMIN can unban a BANNED user
    if (target.status === UserStatus.BANNED && input.status === UserStatus.ACTIVE && !isSuperAdmin) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_ROLE, HttpStatus.FORBIDDEN);
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: target.id },
        data: {
          status: input.status,
          statusReason: input.reason,
          ...(input.status === UserStatus.ACTIVE && !target.approvedAt
            ? { approvedAt: now, approvedById: actor.id }
            : {}),
        },
        select: this.safeUserSelect(),
      });

      if (input.status === UserStatus.BANNED || input.status === UserStatus.SUSPENDED) {
        await tx.refreshToken.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: now, revokeReason: `ACCOUNT_${input.status}` },
        });
        await tx.playbackSession.updateMany({
          where: { studentId: target.id, endedAt: null },
          data: { endedAt: now, terminationReason: `ACCOUNT_${input.status}` },
        });
        if (input.status === UserStatus.BANNED) {
          await tx.deviceBinding.updateMany({
            where: { studentId: target.id, status: 'ACTIVE' },
            data: { status: 'BLOCKED', revokedAt: now, revokedById: actor.id, revokeReason: input.reason },
          });
          await tx.offlineLicense.updateMany({
            where: {
              studentId: target.id,
              status: { in: ['ISSUED', 'DOWNLOADED', 'ACTIVE'] },
            },
            data: { status: 'REVOCATION_PENDING', revokedAt: now, revokeReason: input.reason },
          });
        }
      }

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'USER_STATUS_CHANGED',
          targetType: 'USER',
          targetId: target.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            previousStatus: target.status,
            newStatus: input.status,
            reason: input.reason,
          },
        },
        tx,
      );

      return user;
    });

    if (input.status === UserStatus.BANNED || input.status === UserStatus.SUSPENDED) {
      await this.redis.markUserRevoked(target.id, input.status);
    } else if (input.status === UserStatus.ACTIVE) {
      await this.redis.clearUserRevoked(target.id);
    }

    return this.formatSafeUser(updated);
  }

  async replaceRoles(targetUserId: string, roles: RoleName[], actor: AuthenticatedUser) {
    const target = await this.prisma.user.findFirst({
      where: { id: targetUserId, deletedAt: null },
      include: { userRoles: { include: { role: true } } },
    });
    if (!target) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    const roleRecords = await this.prisma.role.findMany({ where: { name: { in: roles } } });
    if (roleRecords.length !== roles.length) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.deleteMany({ where: { userId: target.id } });
      await tx.userRole.createMany({
        data: roleRecords.map((r) => ({
          userId: target.id,
          roleId: r.id,
          assignedById: actor.id,
        })),
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'USER_ROLES_UPDATED',
          targetType: 'USER',
          targetId: target.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            previousRoles: target.userRoles.map((ur) => ur.role.name),
            newRoles: roles,
          },
        },
        tx,
      );

      return tx.user.findUniqueOrThrow({
        where: { id: target.id },
        select: this.safeUserSelect(),
      });
    });

    return this.formatSafeUser(updated);
  }

  async assertUniqueIdentifiers(phone: string, email: string | null) {
    const existingPhone = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null },
      select: { id: true },
    });
    if (existingPhone) {
      throw new DomainException(ApiErrorCode.CONFLICT_DUPLICATE_PHONE, HttpStatus.CONFLICT);
    }

    if (email) {
      const existingEmail = await this.prisma.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, deletedAt: null },
        select: { id: true },
      });
      if (existingEmail) {
        throw new DomainException(ApiErrorCode.CONFLICT_DUPLICATE_EMAIL, HttpStatus.CONFLICT);
      }
    }
  }

  private safeUserSelect() {
    return {
      id: true,
      fullName: true,
      phone: true,
      email: true,
      status: true,
      statusReason: true,
      approvedAt: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
      userRoles: { include: { role: { select: { name: true } } } },
      studentProfile: true,
      instructorProfile: true,
    } satisfies Prisma.UserSelect;
  }

  private formatSafeUser<T extends { userRoles: Array<{ role: { name: RoleName } }> }>(user: T) {
    const { userRoles, ...rest } = user;
    return {
      ...rest,
      roles: userRoles.map((ur) => ur.role.name),
    };
  }
}
