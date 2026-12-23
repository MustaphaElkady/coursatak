import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  DeviceBindingStatus,
  NotificationType,
  RoleName,
  SecurityAlertEventType,
  SecurityAlertStatus,
  UserStatus,
} from '@prisma/client';
import * as argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { normalizePhone } from '@coursatak/validation';
import { DomainException } from '../../common/exceptions/domain.exception';
import { mapInactiveStatusToException } from '../../common/guards/jwt-auth.guard';
import {
  AuthenticatedUser,
  JwtAccessPayload,
} from '../../common/types/authenticated-user.type';
import { generateOpaqueToken, sha256Hex } from '../../common/utils/crypto.util';
import { generateUuidV7 } from '../../common/utils/uuid.util';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { DevicesService, LoginDeviceContextInput } from '../devices/devices.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';

export interface RegisterStudentInput {
  fullName: string;
  phone: string;
  email?: string;
  password: string;
  university: string;
  faculty?: string;
  academicYear: string;
}

export interface LoginInput {
  identifier: string;
  password: string;
  deviceContext?: LoginDeviceContextInput;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    private readonly usersService: UsersService,
    private readonly devicesService: DevicesService,
    private readonly auditLogs: AuditLogsService,
    private readonly notifications: NotificationsService,
  ) {}

  async registerStudent(input: RegisterStudentInput, ipAddress: string, requestId: string) {
    const phone = normalizePhone(input.phone);
    const email = input.email?.trim().toLowerCase() || null;

    await this.usersService.assertUniqueIdentifiers(phone, email);

    const studentRole = await this.prisma.role.findUniqueOrThrow({
      where: { name: RoleName.STUDENT },
    });

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const studentCode = await this.generateUniqueStudentCode();

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          fullName: input.fullName.trim(),
          phone,
          email,
          passwordHash,
          status: UserStatus.PENDING,
          userRoles: { create: { roleId: studentRole.id } },
          studentProfile: {
            create: {
              studentCode,
              university: input.university.trim(),
              faculty: input.faculty?.trim() || null,
              academicYear: input.academicYear.trim(),
            },
          },
        },
        select: {
          id: true,
          fullName: true,
          phone: true,
          email: true,
          status: true,
          createdAt: true,
          studentProfile: true,
        },
      });

      await this.auditLogs.record(
        {
          actorId: user.id,
          actorRoles: [RoleName.STUDENT],
          action: 'STUDENT_REGISTERED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress,
          requestId,
          metadata: { studentCode, university: input.university.trim() },
        },
        tx,
      );

      return user;
    });

    return {
      user: {
        ...created,
        roles: [RoleName.STUDENT],
      },
      approvalRequired: true,
    };
  }

  async issueLoginChallenge() {
    const challengeId = generateUuidV7();
    const nonce = generateOpaqueToken(32);
    const ttlSeconds = 120;
    await this.redis.storeChallenge(challengeId, nonce, ttlSeconds);
    return {
      challengeId,
      nonce,
      expiresInSeconds: ttlSeconds,
    };
  }

  async login(input: LoginInput, ipAddress: string, userAgent: string | null, requestId: string) {
    const rawIdentifier = input.identifier.trim();
    const isEmail = rawIdentifier.includes('@');
    const normalizedIdentifier = isEmail
      ? rawIdentifier.toLowerCase()
      : normalizePhone(rawIdentifier);

    const lockoutKey = sha256Hex(`${normalizedIdentifier}|${ipAddress}`);
    const maxAttempts = this.config.get('AUTH_LOGIN_MAX_ATTEMPTS');
    const lockoutSeconds = this.config.get('AUTH_LOGIN_LOCKOUT_SECONDS');
    const currentAttempts = await this.redis.getFailedLoginAttempts(lockoutKey);

    if (currentAttempts >= maxAttempts) {
      throw new DomainException(ApiErrorCode.RATE_LIMIT_EXCEEDED, HttpStatus.TOO_MANY_REQUESTS, {
        retryAfterSeconds: lockoutSeconds,
      });
    }

    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        ...(isEmail
          ? { email: { equals: normalizedIdentifier, mode: 'insensitive' } }
          : { phone: normalizedIdentifier }),
      },
      include: {
        userRoles: { include: { role: { select: { name: true } } } },
        studentProfile: true,
        instructorProfile: true,
      },
    });

    if (!user) {
      await this.redis.recordFailedLogin(lockoutKey, lockoutSeconds);
      throw new DomainException(ApiErrorCode.AUTH_INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED);
    }

    const passwordValid = await argon2.verify(user.passwordHash, input.password);
    if (!passwordValid) {
      await this.redis.recordFailedLogin(lockoutKey, lockoutSeconds);
      throw new DomainException(ApiErrorCode.AUTH_INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED);
    }

    // Account status validation (PENDING / REJECTED / SUSPENDED / BANNED blocked immediately)
    if (user.status !== UserStatus.ACTIVE) {
      throw mapInactiveStatusToException(user.status);
    }

    const roles = user.userRoles.map((ur) => ur.role.name);
    const isStudentOnly =
      roles.includes(RoleName.STUDENT) && !roles.some((r) => r !== RoleName.STUDENT);

    let activeDeviceBinding = null;
    if (isStudentOnly) {
      if (!input.deviceContext) {
        throw new DomainException(ApiErrorCode.DEVICE_CONTEXT_REQUIRED, HttpStatus.FORBIDDEN);
      }

      activeDeviceBinding = await this.devicesService.verifyAndBindOnStudentLogin({
        student: {
          id: user.id,
          fullName: user.fullName,
          studentProfile: user.studentProfile
            ? { studentCode: user.studentProfile.studentCode }
            : null,
        },
        identifier: normalizedIdentifier,
        ipAddress,
        requestId,
        device: input.deviceContext,
      });
    }

    await this.redis.resetFailedLogin(lockoutKey);

    const familyId = generateUuidV7();
    const { accessToken, refreshToken, expiresIn } = await this.issueTokenPair({
      userId: user.id,
      roles,
      familyId,
      deviceBindingId: activeDeviceBinding?.id ?? null,
      ipAddress,
      userAgent,
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await this.auditLogs.record({
      actorId: user.id,
      actorRoles: roles,
      action: 'USER_LOGGED_IN',
      targetType: 'USER',
      targetId: user.id,
      ipAddress,
      requestId,
      metadata: {
        deviceBindingId: activeDeviceBinding?.id ?? null,
        platform: activeDeviceBinding?.platform ?? 'WEB',
      },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn,
      user: {
        id: user.id,
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        status: user.status,
        roles,
        studentProfile: user.studentProfile,
        instructorProfile: user.instructorProfile,
      },
      deviceBinding: activeDeviceBinding
        ? {
            id: activeDeviceBinding.id,
            appInstanceId: activeDeviceBinding.appInstanceId,
            platform: activeDeviceBinding.platform,
            deviceModel: activeDeviceBinding.deviceModel,
            attestationStatus: activeDeviceBinding.attestationStatus,
            status: activeDeviceBinding.status,
          }
        : null,
    };
  }

  async refresh(rawRefreshToken: string, ipAddress: string, userAgent: string | null, requestId: string) {
    const tokenHash = sha256Hex(rawRefreshToken);
    const existing = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            userRoles: { include: { role: { select: { name: true } } } },
          },
        },
        deviceBinding: true,
      },
    });

    if (!existing) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    // Refresh token reuse detection: revoke the entire token family immediately
    if (existing.revokedAt !== null || existing.replacedById !== null) {
      const now = new Date();
      await this.prisma.$transaction(async (tx) => {
        await tx.refreshToken.updateMany({
          where: { familyId: existing.familyId, revokedAt: null },
          data: { revokedAt: now, revokeReason: 'REFRESH_TOKEN_REUSE_DETECTED' },
        });

        await this.auditLogs.record(
          {
            actorId: existing.userId,
            actorRoles: existing.user.userRoles.map((r) => r.role.name),
            action: 'REFRESH_TOKEN_REUSE_DETECTED',
            targetType: 'REFRESH_TOKEN',
            targetId: existing.id,
            ipAddress,
            requestId,
            metadata: { familyId: existing.familyId },
          },
          tx,
        );

        if (existing.deviceBindingId) {
          await tx.securityAlert.create({
            data: {
              studentId: existing.userId,
              existingBindingId: existing.deviceBindingId,
              attemptedDeviceFingerprint: existing.deviceBinding?.deviceIdHash ?? 'unknown',
              ipAddress,
              eventType: SecurityAlertEventType.TOKEN_REUSE,
              riskScore: 90,
              riskSignals: { familyId: existing.familyId, reusedTokenId: existing.id },
              status: SecurityAlertStatus.OPEN,
            },
          });
        }
      });

      throw new DomainException(ApiErrorCode.AUTH_REFRESH_REUSE_DETECTED, HttpStatus.UNAUTHORIZED);
    }

    if (existing.expiresAt <= new Date()) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_EXPIRED, HttpStatus.UNAUTHORIZED);
    }

    if (existing.user.deletedAt !== null || existing.user.status !== UserStatus.ACTIVE) {
      throw mapInactiveStatusToException(existing.user.status);
    }

    if (existing.deviceBinding) {
      if (existing.deviceBinding.status === DeviceBindingStatus.REVOKED) {
        throw new DomainException(ApiErrorCode.DEVICE_REVOKED, HttpStatus.FORBIDDEN);
      }
      if (existing.deviceBinding.status === DeviceBindingStatus.BLOCKED) {
        throw new DomainException(ApiErrorCode.DEVICE_BLOCKED, HttpStatus.FORBIDDEN);
      }
    }

    const roles = existing.user.userRoles.map((r) => r.role.name);
    const nextRawRefresh = generateOpaqueToken(48);
    const nextTokenHash = sha256Hex(nextRawRefresh);
    const refreshTtlMs = this.config.get('JWT_REFRESH_TTL_DAYS') * 24 * 60 * 60 * 1000;
    const now = new Date();

    await this.prisma.$transaction(async (tx) => {
      const replacement = await tx.refreshToken.create({
        data: {
          userId: existing.userId,
          deviceBindingId: existing.deviceBindingId,
          familyId: existing.familyId,
          tokenHash: nextTokenHash,
          ipAddress,
          userAgent,
          expiresAt: new Date(now.getTime() + refreshTtlMs),
        },
      });

      await tx.refreshToken.update({
        where: { id: existing.id },
        data: {
          revokedAt: now,
          revokeReason: 'ROTATED',
          replacedById: replacement.id,
        },
      });
    });

    const jti = generateUuidV7();
    const accessToken = await this.signAccessToken({
      sub: existing.userId,
      roles,
      jti,
      sid: existing.familyId,
      did: existing.deviceBindingId,
    });

    return {
      accessToken,
      refreshToken: nextRawRefresh,
      expiresIn: this.config.get('JWT_ACCESS_TTL'),
    };
  }

  async logout(user: AuthenticatedUser) {
    const now = new Date();
    await this.prisma.refreshToken.updateMany({
      where: {
        userId: user.id,
        familyId: user.sessionFamilyId,
        revokedAt: null,
      },
      data: { revokedAt: now, revokeReason: 'USER_LOGOUT' },
    });
    await this.redis.revokeAccessJti(user.jti);

    await this.auditLogs.record({
      actorId: user.id,
      actorRoles: user.roles,
      action: 'USER_LOGGED_OUT',
      targetType: 'USER',
      targetId: user.id,
      ipAddress: user.ipAddress,
      requestId: user.requestId,
      metadata: { familyId: user.sessionFamilyId },
    });

    return { loggedOut: true };
  }

  async logoutAll(user: AuthenticatedUser) {
    const now = new Date();
    const res = await this.prisma.refreshToken.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now, revokeReason: 'USER_LOGOUT_ALL' },
    });
    await this.redis.revokeAccessJti(user.jti);

    await this.auditLogs.record({
      actorId: user.id,
      actorRoles: user.roles,
      action: 'USER_LOGGED_OUT_ALL',
      targetType: 'USER',
      targetId: user.id,
      ipAddress: user.ipAddress,
      requestId: user.requestId,
      metadata: { revokedSessions: res.count },
    });

    return { loggedOutAll: true, revokedSessions: res.count };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        status: true,
        approvedAt: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: { include: { role: { select: { name: true } } } },
        studentProfile: true,
        instructorProfile: true,
        assistantDelegations: {
          where: { isActive: true },
          include: {
            instructor: { select: { id: true, displayNameAr: true, displayNameEn: true } },
          },
        },
        deviceBindings: {
          where: { status: DeviceBindingStatus.ACTIVE },
          select: {
            id: true,
            appInstanceId: true,
            platform: true,
            deviceModel: true,
            osVersion: true,
            attestationStatus: true,
            status: true,
            firstBoundAt: true,
            lastSeenAt: true,
          },
        },
      },
    });

    const { userRoles, deviceBindings, ...rest } = user;
    return {
      ...rest,
      roles: userRoles.map((r) => r.role.name),
      activeDeviceBinding: deviceBindings[0] ?? null,
    };
  }

  async requestPasswordReset(identifier: string, ipAddress: string, requestId: string) {
    const trimmed = identifier.trim();
    const isEmail = trimmed.includes('@');
    const normalized = isEmail ? trimmed.toLowerCase() : normalizePhone(trimmed);

    const user = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        status: UserStatus.ACTIVE,
        ...(isEmail
          ? { email: { equals: normalized, mode: 'insensitive' } }
          : { phone: normalized }),
      },
      select: { id: true, fullName: true },
    });

    if (user) {
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt,
          requestedIp: ipAddress,
        },
      });

      await this.notifications.createAndDispatch({
        userId: user.id,
        type: NotificationType.SYSTEM_ANNOUNCEMENT,
        titleAr: 'طلب إعادة تعيين كلمة المرور',
        titleEn: 'Password Reset Requested',
        bodyAr: 'تم استلام طلب لإعادة تعيين كلمة المرور الخاصة بحسابك.',
        bodyEn: 'A password reset request was received for your account.',
        payload: { expiresAt: expiresAt.toISOString() },
        priority: 'HIGH',
      });

      await this.auditLogs.record({
        actorId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        targetType: 'USER',
        targetId: user.id,
        ipAddress,
        requestId,
      });
    }

    // Always return generic acceptance to prevent account enumeration
    return { accepted: true };
  }

  async confirmPasswordReset(
    rawToken: string,
    newPassword: string,
    ipAddress: string,
    requestId: string,
  ) {
    const tokenHash = sha256Hex(rawToken);
    const record = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash } });

    if (!record || record.usedAt !== null || record.expiresAt <= new Date()) {
      throw new DomainException(ApiErrorCode.AUTH_RESET_TOKEN_INVALID, HttpStatus.BAD_REQUEST);
    }

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: now },
      });
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      });
      await tx.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'PASSWORD_RESET' },
      });
      await this.auditLogs.record(
        {
          actorId: record.userId,
          action: 'PASSWORD_RESET_COMPLETED',
          targetType: 'USER',
          targetId: record.userId,
          ipAddress,
          requestId,
        },
        tx,
      );
    });

    return { reset: true };
  }

  async changePassword(user: AuthenticatedUser, currentPassword: string, newPassword: string) {
    const dbUser = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    const valid = await argon2.verify(dbUser.passwordHash, currentPassword);
    if (!valid) {
      throw new DomainException(ApiErrorCode.AUTH_INVALID_CREDENTIALS, HttpStatus.UNAUTHORIZED);
    }

    const passwordHash = await argon2.hash(newPassword, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 1,
    });

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, familyId: { not: user.sessionFamilyId }, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'PASSWORD_CHANGED' },
      });
      await this.auditLogs.record(
        {
          actorId: user.id,
          actorRoles: user.roles,
          action: 'PASSWORD_CHANGED',
          targetType: 'USER',
          targetId: user.id,
          ipAddress: user.ipAddress,
          requestId: user.requestId,
        },
        tx,
      );
    });

    return { changed: true };
  }

  private async issueTokenPair(params: {
    userId: string;
    roles: RoleName[];
    familyId: string;
    deviceBindingId: string | null;
    ipAddress: string;
    userAgent: string | null;
  }) {
    const jti = generateUuidV7();
    const accessToken = await this.signAccessToken({
      sub: params.userId,
      roles: params.roles,
      jti,
      sid: params.familyId,
      did: params.deviceBindingId,
    });

    const rawRefreshToken = generateOpaqueToken(48);
    const refreshTtlMs = this.config.get('JWT_REFRESH_TTL_DAYS') * 24 * 60 * 60 * 1000;

    await this.prisma.refreshToken.create({
      data: {
        userId: params.userId,
        deviceBindingId: params.deviceBindingId,
        familyId: params.familyId,
        tokenHash: sha256Hex(rawRefreshToken),
        ipAddress: params.ipAddress,
        userAgent: params.userAgent,
        expiresAt: new Date(Date.now() + refreshTtlMs),
      },
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: this.config.get('JWT_ACCESS_TTL'),
    };
  }

  private signAccessToken(payload: JwtAccessPayload): Promise<string> {
    return this.jwtService.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET'),
      expiresIn: this.config.get('JWT_ACCESS_TTL'),
    });
  }

  private async generateUniqueStudentCode(): Promise<string> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const code = `STU-${String(randomInt(100000, 999999))}`;
      const exists = await this.prisma.studentProfile.findUnique({
        where: { studentCode: code },
        select: { id: true },
      });
      if (!exists) {
        return code;
      }
    }
    return `STU-${generateUuidV7().slice(0, 8).toUpperCase()}`;
  }
}
