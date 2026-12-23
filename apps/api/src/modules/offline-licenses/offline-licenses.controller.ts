import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OfflineLicenseStatus, RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { API_HEADERS } from '@coursatak/api-contracts';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireBoundDevice } from '../../common/decorators/require-bound-device.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { OfflineLicensesService } from './offline-licenses.service';

export class RequestOfflineLicenseDto {
  @IsUUID()
  lessonId!: string;
}

export class ConfirmDownloadDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  fileSizeBytes?: number;
}

export class SyncOfflineLicensesDto {
  @IsArray()
  @IsUUID('all', { each: true })
  licenseIds!: string[];
}

export class ListOfflineLicensesQueryDto {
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
  @IsEnum(OfflineLicenseStatus)
  status?: OfflineLicenseStatus;
}

export class RevokeOfflineLicenseDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

@ApiTags('Offline DRM Licenses')
@ApiBearerAuth()
@Controller('offline-licenses')
export class OfflineLicensesController {
  constructor(private readonly offlineLicensesService: OfflineLicensesService) {}

  @Post('request')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Request persistent offline DRM license bound to student and device (enforces all 3 gates)' })
  request(
    @Body() dto: RequestOfflineLicenseDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.offlineLicensesService.requestOfflineLicense(dto.lessonId, actor, appInstanceId);
  }

  @Post(':id/confirm-download')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Confirm encrypted download completion on bound device' })
  confirmDownload(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmDownloadDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.offlineLicensesService.confirmDownload(id, dto.fileSizeBytes, actor, appInstanceId);
  }

  @Post(':id/renew')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Renew offline DRM license after full 3-gate entitlement revalidation' })
  renew(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.offlineLicensesService.renewLicense(id, actor, appInstanceId);
  }

  @Post('sync')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Synchronize local offline licenses on reconnect and enforce pending revocations' })
  sync(@Body() dto: SyncOfflineLicensesDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.offlineLicensesService.syncOnReconnect(dto.licenseIds, actor);
  }

  @Get('me')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'List own offline licenses on bound device' })
  listMine(@CurrentUser() actor: AuthenticatedUser) {
    return this.offlineLicensesService.listForStudent(actor);
  }

  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'List issued offline DRM licenses across students and devices' })
  async listAll(@Query() query: ListOfflineLicensesQueryDto) {
    const { items, pagination } = await this.offlineLicensesService.listAll(query);
    return withMeta(items, { pagination });
  }

  @Post(':id/revoke')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Revoke an offline DRM license server-side' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevokeOfflineLicenseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.offlineLicensesService.revokeByAdmin(id, dto.reason, actor);
  }
}
