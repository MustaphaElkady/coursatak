import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName, SecurityAlertEventType, SecurityAlertStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { SecurityAlertsService } from './security-alerts.service';

export class ListSecurityAlertsQueryDto {
  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsEnum(SecurityAlertStatus)
  status?: SecurityAlertStatus;

  @IsOptional()
  @IsEnum(SecurityAlertEventType)
  eventType?: SecurityAlertEventType;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  minRiskScore?: number;
}

export class ResolveSecurityAlertDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

@ApiTags('Security Alerts')
@ApiBearerAuth()
@Controller('security-alerts')
export class SecurityAlertsController {
  constructor(private readonly securityAlertsService: SecurityAlertsService) {}

  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'List device security alerts with open count (cursor paginated)' })
  async list(@Query() query: ListSecurityAlertsQueryDto) {
    const { items, pagination, openCount } = await this.securityAlertsService.list(query);
    return withMeta(items, { pagination, openCount });
  }

  @Get(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Inspect full security alert detail, device comparison, and prior incidents' })
  findDetail(@Param('id', ParseUUIDPipe) id: string) {
    return this.securityAlertsService.findDetailOrThrow(id);
  }

  @Post(':id/actions/approve-reset')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'APPROVE_AND_RESET_DEVICE — revoke old binding/sessions/licenses and allow re-binding' })
  approveAndReset(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveSecurityAlertDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.securityAlertsService.approveAndResetDevice(id, dto.reason, actor);
  }

  @Post(':id/actions/keep-blocked')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'KEEP_BLOCKED — keep original binding active and reject unrecognized device' })
  keepBlocked(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveSecurityAlertDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.securityAlertsService.keepBlocked(id, dto.reason, actor);
  }

  @Post(':id/actions/permanently-ban')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'PERMANENTLY_BAN — permanently ban student and revoke all tokens/entitlements' })
  permanentlyBan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveSecurityAlertDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.securityAlertsService.permanentlyBan(id, dto.reason, actor);
  }
}
