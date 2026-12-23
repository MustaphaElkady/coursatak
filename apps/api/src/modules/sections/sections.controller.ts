import { Body, Controller, Delete, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { SectionsService } from './sections.service';

export class CreateSectionDto {
  @IsString()
  @IsNotEmpty()
  titleAr!: string;

  @IsOptional()
  @IsString()
  titleEn?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class UpdateSectionDto {
  @IsOptional()
  @IsString()
  titleAr?: string;

  @IsOptional()
  @IsString()
  titleEn?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  position?: number;
}

export class ReorderIdsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsUUID('all', { each: true })
  orderedIds!: string[];
}

@ApiTags('Course Sections')
@ApiBearerAuth()
@Controller()
export class SectionsController {
  constructor(private readonly sectionsService: SectionsService) {}

  @Post('courses/:courseId/sections')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Create a section inside an owned course' })
  create(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: CreateSectionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sectionsService.create(courseId, dto, actor);
  }

  @Patch('sections/:id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Update a section' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSectionDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sectionsService.update(id, dto, actor);
  }

  @Patch('courses/:courseId/sections/reorder')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Reorder course sections atomically' })
  reorder(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: ReorderIdsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.sectionsService.reorder(courseId, dto.orderedIds, actor);
  }

  @Delete('sections/:id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Delete a course section' })
  remove(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.sectionsService.remove(id, actor);
  }
}
