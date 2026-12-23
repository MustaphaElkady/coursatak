import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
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
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { LessonsService } from './lessons.service';

export class CreateLessonDto {
  @IsString()
  @IsNotEmpty()
  titleAr!: string;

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
  @IsUUID()
  videoAssetId?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  durationSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsBoolean()
  allowOfflineDownload?: boolean;
}

export class UpdateLessonDto {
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
  @IsUUID()
  videoAssetId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  durationSeconds?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;

  @IsOptional()
  @IsBoolean()
  allowOfflineDownload?: boolean;
}

export class ReorderLessonsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('all', { each: true })
  orderedIds!: string[];
}

export class UpdateLessonProgressDto {
  @IsInt()
  @Min(0)
  lastPositionSeconds!: number;

  @IsInt()
  @Min(0)
  @Max(100)
  completionPercentage!: number;
}

@ApiTags('Lessons')
@ApiBearerAuth()
@Controller()
export class LessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Post('sections/:sectionId/lessons')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Create a lesson inside a course section' })
  create(
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @Body() dto: CreateLessonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.lessonsService.create(sectionId, dto, actor);
  }

  @Get('lessons/:id')
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Get protected lesson detail (enforces 3-gate entitlement for students)' })
  findDetail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.lessonsService.findDetail(id, actor, appInstanceId);
  }

  @Patch('lessons/:id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Update lesson metadata or attached DRM video asset' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLessonDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.lessonsService.update(id, dto, actor);
  }

  @Patch('sections/:sectionId/lessons/reorder')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Reorder lessons within a section' })
  reorder(
    @Param('sectionId', ParseUUIDPipe) sectionId: string,
    @Body() dto: ReorderLessonsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.lessonsService.reorder(sectionId, dto.orderedIds, actor);
  }

  @Delete('lessons/:id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Soft-delete a lesson' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.lessonsService.softDelete(id, actor);
  }

  @Put('lessons/:id/progress')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Update student lesson playback progress (enforces 3-gate entitlement)' })
  updateProgress(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLessonProgressDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.lessonsService.updateProgress(id, dto, actor, appInstanceId);
  }
}
