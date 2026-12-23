import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName, UserStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireBoundDevice } from '../../common/decorators/require-bound-device.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { StudentsService } from './students.service';

export class ListStudentsQueryDto {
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
  @IsEnum(UserStatus)
  status?: UserStatus;

  @IsOptional()
  @IsString()
  university?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsString()
  search?: string;
}

export class UpdateOwnStudentProfileDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsString()
  university?: string;

  @IsOptional()
  @IsString()
  faculty?: string;

  @IsOptional()
  @IsString()
  academicYear?: string;
}

@ApiTags('Students')
@ApiBearerAuth()
@Controller('students')
export class StudentsController {
  constructor(private readonly studentsService: StudentsService) {}

  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Search and filter student directory' })
  async list(@Query() query: ListStudentsQueryDto) {
    const { items, pagination } = await this.studentsService.list(query);
    return withMeta(items, { pagination });
  }

  @Get('me/overview')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Student mobile home screen overview (requires bound device)' })
  getMyOverview(@CurrentUser() user: AuthenticatedUser) {
    return this.studentsService.getMyOverview(user.id);
  }

  @Patch('me/profile')
  @Roles(RoleName.STUDENT)
  @ApiOperation({ summary: 'Update own student profile details' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOwnStudentProfileDto,
  ) {
    return this.studentsService.updateOwnProfile(user.id, dto);
  }

  @Get(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'View student profile (instructors strictly scoped to own enrolled students)' })
  getProfile(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.studentsService.getDetailedProfile(id, actor);
  }
}
