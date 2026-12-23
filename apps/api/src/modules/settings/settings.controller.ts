import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DeviceSecurityMode, Prisma, RoleName } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsObject, IsOptional, IsString, Max, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { SettingsService } from './settings.service';

export class UpdateSecurityPolicyDto {
  @IsOptional()
  @IsEnum(DeviceSecurityMode)
  deviceSecurityMode?: DeviceSecurityMode;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  deviceLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  defaultOfflineLicenseDays?: number;

  @IsOptional()
  @IsInt()
  @Min(60)
  @Max(3600)
  onlineAuthTtlSeconds?: number;

  @IsOptional()
  @IsBoolean()
  requirePlatformAttestation?: boolean;

  @IsOptional()
  @IsBoolean()
  blockPlaybackOnOpenAlert?: boolean;

  @IsOptional()
  @IsBoolean()
  maskWatermarkPhone?: boolean;
}

export class UpsertPlatformSettingDto {
  @IsString()
  @IsNotEmpty()
  key!: string;

  @IsObject()
  value!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  description?: string;
}

@ApiTags('Settings & Security Policies')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('security-policy')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Get active platform device & offline license security policy' })
  getSecurityPolicy() {
    return this.settingsService.getActiveSecurityPolicy();
  }

  @Patch('security-policy')
  @Roles(RoleName.SUPER_ADMIN)
  @ApiOperation({ summary: 'Update global security policy (e.g., HOLD_FOR_ADMIN_APPROVAL vs STRICT_AUTO_BAN)' })
  updateSecurityPolicy(
    @Body() dto: UpdateSecurityPolicyDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settingsService.updateSecurityPolicy(dto, actor);
  }

  @Get('platform')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'List platform settings' })
  listPlatformSettings() {
    return this.settingsService.listPlatformSettings();
  }

  @Patch('platform')
  @Roles(RoleName.SUPER_ADMIN)
  @ApiOperation({ summary: 'Upsert a platform setting key/value' })
  upsertPlatformSetting(
    @Body() dto: UpsertPlatformSettingDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.settingsService.upsertPlatformSetting(
      dto.key,
      dto.value as Prisma.InputJsonValue,
      dto.description,
      actor,
    );
  }
}
