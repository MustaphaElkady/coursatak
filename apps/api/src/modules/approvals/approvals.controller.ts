import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { ApprovalsService } from './approvals.service';

export class PendingStudentsQueryDto {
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
}

export class CourseGrantDto {
  @IsUUID()
  courseId!: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsUUID()
  paymentRecordId?: string;

  @IsOptional()
  @IsString()
  note?: string;
}

export class ApproveStudentDto {
  @IsOptional()
  @IsString()
  note?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CourseGrantDto)
  enrollments?: CourseGrantDto[];
}

export class RejectStudentDto {
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

@ApiTags('Admin Approvals & Overview')
@ApiBearerAuth()
@Controller()
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Get('approvals/pending-students')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'List PENDING student registrations awaiting payment/admin approval' })
  async listPending(@Query() query: PendingStudentsQueryDto) {
    const { items, pagination } = await this.approvalsService.listPendingStudents(
      query.page,
      query.limit,
    );
    return withMeta(items, { pagination });
  }

  @Post('approvals/students/:studentId/approve')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Approve student account and optionally grant explicit course enrollments' })
  approveStudent(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: ApproveStudentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.approvalsService.approveStudent(studentId, dto, actor);
  }

  @Post('approvals/students/:studentId/reject')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Reject student registration with mandatory reason' })
  rejectStudent(
    @Param('studentId', ParseUUIDPipe) studentId: string,
    @Body() dto: RejectStudentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.approvalsService.rejectStudent(studentId, dto.reason, actor);
  }

  @Get('admin/overview')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Platform overview KPIs, recent registrations, and security incidents' })
  getOverview() {
    return this.approvalsService.getAdminOverview();
  }
}
