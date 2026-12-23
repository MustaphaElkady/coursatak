import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CourseMaterialType, RoleName } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';
import { API_HEADERS } from '@coursatak/api-contracts';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireBoundDevice } from '../../common/decorators/require-bound-device.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { DocumentsService } from './documents.service';

export class MaterialUploadUrlDto {
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  contentType!: string;
}

export class RegisterMaterialDto {
  @IsOptional()
  @IsUUID()
  lessonId?: string;

  @IsString()
  @IsNotEmpty()
  titleAr!: string;

  @IsOptional()
  @IsString()
  titleEn?: string;

  @IsString()
  @IsNotEmpty()
  fileKey!: string;

  @IsString()
  @IsNotEmpty()
  mimeType!: string;

  @IsInt()
  @Min(1)
  fileSizeBytes!: number;

  @IsOptional()
  @IsEnum(CourseMaterialType)
  type?: CourseMaterialType;

  @IsOptional()
  @IsBoolean()
  allowDownload?: boolean;
}

@ApiTags('Documents & PDF Materials')
@ApiBearerAuth()
@Controller()
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post('courses/:courseId/materials/upload-url')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Generate pre-signed S3 upload URL for course PDF notes' })
  uploadUrl(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: MaterialUploadUrlDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.documentsService.createUploadUrl(courseId, dto.fileName, dto.contentType, actor);
  }

  @Post('courses/:courseId/materials')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Register uploaded course PDF material metadata' })
  register(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Body() dto: RegisterMaterialDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.documentsService.registerMaterial(courseId, dto, actor);
  }

  @Get('courses/:courseId/materials')
  @RequireBoundDevice()
  @ApiOperation({ summary: 'List course materials (enforces 3-gate check for students)' })
  list(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.documentsService.listForCourse(courseId, actor, appInstanceId);
  }

  @Get('documents/:materialId/access-url')
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Generate short-lived pre-signed PDF access URL after 3-gate entitlement check' })
  accessUrl(
    @Param('materialId', ParseUUIDPipe) materialId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.documentsService.getSignedAccessUrl(materialId, actor, appInstanceId);
  }

  @Delete('documents/:materialId')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'Delete a course PDF material' })
  remove(
    @Param('materialId', ParseUUIDPipe) materialId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.documentsService.deleteMaterial(materialId, actor);
  }
}
