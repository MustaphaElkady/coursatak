import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeviceBindingStatus, DevicePlatform, RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { DevicesService } from './devices.service';

export class ListDevicesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsEnum(DeviceBindingStatus)
  status?: DeviceBindingStatus;

  @IsOptional()
  @IsEnum(DevicePlatform)
  platform?: DevicePlatform;
}

export class RevokeDeviceDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

@ApiTags('Device Bindings')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly devicesService: DevicesService) {}

  @Get('me')
  @Roles(RoleName.STUDENT)
  @ApiOperation({ summary: 'View student own bound devices history' })
  getMine(@CurrentUser() user: AuthenticatedUser) {
    return this.devicesService.getMyDevices(user.id);
  }

  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'List device bindings across students' })
  async list(@Query() query: ListDevicesQueryDto) {
    const { items, pagination } = await this.devicesService.list(query);
    return withMeta(items, { pagination });
  }

  @Get(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Inspect a specific device binding' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.devicesService.findByIdOrThrow(id);
  }

  @Post(':id/revoke')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Revoke/reset a device binding with mandatory audit reason' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeDeviceDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.devicesService.revokeBinding(id, dto.reason, actor);
  }
}
