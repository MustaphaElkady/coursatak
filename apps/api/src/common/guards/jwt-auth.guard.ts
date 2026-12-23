import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { UserStatus } from '@prisma/client';
import { Request } from 'express';
import { API_HEADERS, ApiErrorCode } from '@coursatak/api-contracts';
import { AppConfigService } from '../../config/app-config.service';
import { PrismaService } from '../../database/prisma.service';
import { RedisService } from '../../database/redis.service';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { DomainException } from '../exceptions/domain.exception';
import { AuthenticatedUser, JwtAccessPayload } from '../types/authenticated-user.type';
import { generateUuidV7 } from '../utils/uuid.util';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly config: AppConfigService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser; requestId?: string }>();

    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    const token = authHeader.slice('Bearer '.length).trim();
    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET'),
      });
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TokenExpiredError') {
        throw new DomainException(ApiErrorCode.AUTH_TOKEN_EXPIRED, HttpStatus.UNAUTHORIZED);
      }
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    if (await this.redis.isAccessJtiRevoked(payload.jti)) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    const revokedReason = await this.redis.getUserRevokedReason(payload.sub);
    if (revokedReason === 'BANNED') {
      throw new DomainException(ApiErrorCode.AUTH_ACCOUNT_BANNED, HttpStatus.FORBIDDEN);
    }
    if (revokedReason === 'SUSPENDED') {
      throw new DomainException(ApiErrorCode.AUTH_ACCOUNT_SUSPENDED, HttpStatus.FORBIDDEN);
    }

    if (payload.did && (await this.redis.isDeviceRevoked(payload.did))) {
      throw new DomainException(ApiErrorCode.DEVICE_REVOKED, HttpStatus.FORBIDDEN);
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        status: true,
        deletedAt: true,
        userRoles: { include: { role: { select: { name: true } } } },
        instructorProfile: { select: { id: true } },
      },
    });

    if (!user || user.deletedAt !== null) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw mapInactiveStatusToException(user.status);
    }

    const forwarded = request.headers['x-forwarded-for'];
    const ipAddress =
      typeof forwarded === 'string' && forwarded.length > 0
        ? forwarded.split(',')[0].trim()
        : request.ip || request.socket?.remoteAddress || '127.0.0.1';

    const requestId =
      request.requestId ||
      (request.headers[API_HEADERS.REQUEST_ID] as string) ||
      `req_${generateUuidV7()}`;
    request.requestId = requestId;

    request.user = {
      id: user.id,
      roles: user.userRoles.map((ur) => ur.role.name),
      jti: payload.jti,
      sessionFamilyId: payload.sid,
      deviceBindingId: payload.did ?? null,
      instructorId: user.instructorProfile?.id ?? null,
      ipAddress,
      requestId,
    };

    return true;
  }
}

export function mapInactiveStatusToException(status: UserStatus): DomainException {
  switch (status) {
    case UserStatus.PENDING:
      return new DomainException(ApiErrorCode.AUTH_ACCOUNT_PENDING, HttpStatus.FORBIDDEN);
    case UserStatus.REJECTED:
      return new DomainException(ApiErrorCode.AUTH_ACCOUNT_REJECTED, HttpStatus.FORBIDDEN);
    case UserStatus.SUSPENDED:
      return new DomainException(ApiErrorCode.AUTH_ACCOUNT_SUSPENDED, HttpStatus.FORBIDDEN);
    case UserStatus.BANNED:
      return new DomainException(ApiErrorCode.AUTH_ACCOUNT_BANNED, HttpStatus.FORBIDDEN);
    default:
      return new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
  }
}
