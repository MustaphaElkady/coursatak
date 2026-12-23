import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RoleName } from '@prisma/client';
import { Request } from 'express';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { DomainException } from '../exceptions/domain.exception';
import { AuthenticatedUser } from '../types/authenticated-user.type';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleName[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;
    if (!user) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    const hasRole = requiredRoles.some((role) => user.roles.includes(role));
    if (!hasRole) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_ROLE, HttpStatus.FORBIDDEN);
    }
    return true;
  }
}
