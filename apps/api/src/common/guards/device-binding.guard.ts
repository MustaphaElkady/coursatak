import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DeviceBinding, DeviceBindingStatus, RoleName } from '@prisma/client';
import { Request } from 'express';
import { API_HEADERS, ApiErrorCode } from '@coursatak/api-contracts';
import { PrismaService } from '../../database/prisma.service';
import { REQUIRE_BOUND_DEVICE_KEY } from '../decorators/require-bound-device.decorator';
import { DomainException } from '../exceptions/domain.exception';
import { AuthenticatedUser } from '../types/authenticated-user.type';

@Injectable()
export class DeviceBindingGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<boolean>(REQUIRE_BOUND_DEVICE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser; deviceBinding?: DeviceBinding }>();
    const user = request.user;
    if (!user) {
      throw new DomainException(ApiErrorCode.AUTH_TOKEN_INVALID, HttpStatus.UNAUTHORIZED);
    }

    // Staff roles (SUPER_ADMIN, ADMIN, INSTRUCTOR, ASSISTANT) do not bind mobile devices
    const isStaff = user.roles.some((r) => r !== RoleName.STUDENT);
    if (isStaff && !user.roles.includes(RoleName.STUDENT)) {
      return true;
    }

    const appInstanceId = (request.headers[API_HEADERS.APP_INSTANCE_ID] as string | undefined)?.trim();
    if (!user.deviceBindingId || !appInstanceId) {
      throw new DomainException(ApiErrorCode.DEVICE_NOT_BOUND, HttpStatus.FORBIDDEN);
    }

    const binding = await this.prisma.deviceBinding.findUnique({
      where: { id: user.deviceBindingId },
    });

    if (!binding || binding.studentId !== user.id || binding.appInstanceId !== appInstanceId) {
      throw new DomainException(ApiErrorCode.DEVICE_NOT_BOUND, HttpStatus.FORBIDDEN);
    }

    if (binding.status === DeviceBindingStatus.REVOKED) {
      throw new DomainException(ApiErrorCode.DEVICE_REVOKED, HttpStatus.FORBIDDEN);
    }
    if (binding.status === DeviceBindingStatus.BLOCKED) {
      throw new DomainException(ApiErrorCode.DEVICE_BLOCKED, HttpStatus.FORBIDDEN);
    }

    request.deviceBinding = binding;
    return true;
  }
}
