import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CourseStatus, RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumberString,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { SLUG_REGEX } from '@coursatak/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { withMeta } from '../../common/interceptors/response-envelope.interceptor';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { CoursesService } from './courses.service';

export class ListCoursesQueryDto {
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
  subjectId?: string;

  @IsOptional()
  @IsUUID()
  instructorId?: string;

  @IsOptional()
  @IsEnum(CourseStatus)
  status?: CourseStatus;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  mineOnly?: boolean;
}

export class CreateCourseDto {
  @IsOptional()
  @IsUUID()
  instructorId?: string;

  @IsUUID()
  subjectId!: string;

  @IsString()
  @IsNotEmpty()
  titleAr!: string;

  @IsOptional()
  @IsString()
  titleEn?: string;

  @IsString()
  @Matches(SLUG_REGEX)
  slug!: string;

  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @IsOptional()
  @IsString()
  descriptionEn?: string;

  @IsOptional()
  @IsString()
  academicLevel?: string;

  @IsOptional()
  @IsNumberString()
  priceAmount?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  offlineLicenseDaysOverride?: number;
}

export class UpdateCourseDto {
  @IsOptional()
  @IsUUID()
  subjectId?: string;

  @IsOptional()
  @IsString()
  titleAr?: string;

  @IsOptional()
  @IsString()
  titleEn?: string;

  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @IsOptional()
  @IsString()
  descriptionEn?: string;

  @IsOptional()
  @IsString()
  academicLevel?: string;

  @IsOptional()
  @IsNumberString()
  priceAmount?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(30)
  offlineLicenseDaysOverride?: number | null;
}

export class ThumbnailUploadUrlDto {
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  contentType!: string;
}

export class RegisterThumbnailDto {
  @IsString()
  @IsNotEmpty()
  storageKey!: string;

  @IsString()
  @IsNotEmpty()
  mimeType!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  width?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  height?: number;
}

@ApiTags('Courses')
@ApiBearerAuth()
@Controller('courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  @ApiOperation({ summary: 'List courses (role-scoped for instructors, enrollment-annotated for students)' })
  async list(@Query() query: ListCoursesQueryDto, @CurrentUser() actor: AuthenticatedUser) {
    const { items, pagination } = await this.coursesService.list(query, actor);
    return withMeta(items, { pagination });
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get course details, sections, and lesson outline' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.coursesService.findByIdOrThrow(id, actor);
  }

  @Post()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Create a course (instructors may only create under their own profile)' })
  create(@Body() dto: CreateCourseDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.coursesService.create(dto, actor);
  }

  @Patch(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Update a course (enforces instructor ownership)' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCourseDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.coursesService.update(id, dto, actor);
  }

  @Patch(':id/publish')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Publish a course' })
  publish(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.coursesService.publish(id, actor);
  }

  @Patch(':id/archive')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Archive a course' })
  archive(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.coursesService.archive(id, actor);
  }

  @Delete(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Soft-delete a course' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.coursesService.softDelete(id, actor);
  }

  @Post(':id/thumbnail/upload-url')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Issue pre-signed S3 upload URL for course thumbnail' })
  thumbnailUploadUrl(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ThumbnailUploadUrlDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.coursesService.createThumbnailUploadUrl(id, dto.fileName, dto.contentType, actor);
  }

  @Put(':id/thumbnail')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Register uploaded course thumbnail metadata' })
  registerThumbnail(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegisterThumbnailDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.coursesService.registerThumbnail(id, dto, actor);
  }
}
