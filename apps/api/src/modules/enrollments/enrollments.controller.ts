import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { EnrollmentStatus, RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { EnrollmentsService } from './enrollments.service';

export class ListEnrollmentsQueryDto {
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
  courseId?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsEnum(EnrollmentStatus)
  status?: EnrollmentStatus;
}

export class CreateEnrollmentDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsUUID()
  courseId!: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsUUID()
  paymentRecordId?: string;

  @IsOptional()
  @IsBoolean()
  activateImmediately?: boolean;

  @IsOptional()
  @IsString()
  note?: string;
}

export class ApproveEnrollmentDto {
  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class EnrollmentReasonDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class UpdateEnrollmentExpiryDto {
  @IsOptional()
  @IsDateString()
  expiresAt!: string | null;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

@ApiTags('Enrollments')
@ApiBearerAuth()
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'List enrollments (instructors/assistants scoped strictly to own courses)' })
  async list(@Query() query: ListEnrollmentsQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    const { items, pagination } = await this.enrollmentsService.list(query, actor);
    return withMeta(items, { pagination });
  }

  @Get('me')
  @Roles(RoleName.STUDENT)
  @ApiOperation({ summary: 'List authenticated student own course enrollments' })
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.enrollmentsService.listForStudent(user.id);
  }

  @Post()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.STUDENT)
  @ApiOperation({ summary: 'Create course-specific enrollment (admin grant or student request)' })
  create(@Body() dto: CreateEnrollmentDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.enrollmentsService.createEnrollment(dto, actor);
  }

  @Post(':id/approve')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Approve a pending course enrollment' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveEnrollmentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.enrollmentsService.approve(id, dto, actor);
  }

  @Post(':id/reject')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Reject a pending course enrollment with reason' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnrollmentReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.enrollmentsService.reject(id, dto.reason, actor);
  }

  @Post(':id/revoke')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Revoke an active course enrollment immediately (terminates sessions & offline renewal)' })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnrollmentReasonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.enrollmentsService.revoke(id, dto.reason, actor);
  }

  @Patch(':id/expiry')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Update enrollment expiration timestamp' })
  updateExpiry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEnrollmentExpiryDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.enrollmentsService.updateExpiry(id, dto.expiresAt, dto.reason, actor);
  }

  @Get(':id/history')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'View append-only status transition history for an enrollment' })
  getHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.enrollmentsService.getHistory(id);
  }
}
