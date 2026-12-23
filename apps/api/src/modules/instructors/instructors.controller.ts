import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InstructorStatus, RoleName } from '@prisma/client';
import {
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';
import { AssistantPermission } from '@coursatak/shared-types';
import { E164_PHONE_REGEX } from '@coursatak/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { InstructorsService } from './instructors.service';

export class CreateInstructorDto {
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsString()
  @Matches(E164_PHONE_REGEX)
  phone!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @IsNotEmpty()
  displayNameAr!: string;

  @IsOptional()
  @IsString()
  displayNameEn?: string;

  @IsOptional()
  @IsString()
  bioAr?: string;

  @IsOptional()
  @IsString()
  bioEn?: string;

  @IsString()
  @IsNotEmpty()
  specializationAr!: string;

  @IsOptional()
  @IsString()
  specializationEn?: string;
}

export class UpdateInstructorProfileDto {
  @IsOptional()
  @IsString()
  displayNameAr?: string;

  @IsOptional()
  @IsString()
  displayNameEn?: string;

  @IsOptional()
  @IsString()
  bioAr?: string;

  @IsOptional()
  @IsString()
  bioEn?: string;

  @IsOptional()
  @IsString()
  specializationAr?: string;

  @IsOptional()
  @IsString()
  specializationEn?: string;

  @IsOptional()
  @IsString()
  avatarStorageKey?: string;
}

export class UpdateInstructorStatusDto {
  @IsEnum(InstructorStatus)
  status!: InstructorStatus;
}

export class DelegateAssistantDto {
  @IsUUID()
  assistantUserId!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsEnum(AssistantPermission, { each: true })
  permissions!: AssistantPermission[];
}

@ApiTags('Instructors')
@ApiBearerAuth()
@Controller('instructors')
export class InstructorsController {
  constructor(private readonly instructorsService: InstructorsService) {}

  @Get()
  @ApiOperation({ summary: 'List instructors' })
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.instructorsService.list(actor);
  }

  @Get('me/overview')
  @Roles(RoleName.INSTRUCTOR, RoleName.ASSISTANT, RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Instructor dashboard overview metrics (strictly scoped to own resources)' })
  getMyOverview(@CurrentUser() actor: AuthenticatedUser) {
    return this.instructorsService.getMyOverview(actor);
  }

  @Post()
  @Roles(RoleName.SUPER_ADMIN)
  @ApiOperation({ summary: 'Provision a new instructor account and profile' })
  create(@Body() dto: CreateInstructorDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.instructorsService.create(dto, actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get instructor profile and courses' })
  findOne(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.instructorsService.findByIdOrThrow(id, actor);
  }

  @Patch(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Update instructor profile (owning instructor or admin only)' })
  updateProfile(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInstructorProfileDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.instructorsService.updateProfile(id, dto, actor);
  }

  @Patch(':id/status')
  @Roles(RoleName.SUPER_ADMIN)
  @ApiOperation({ summary: 'Activate, deactivate, or suspend an instructor' })
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateInstructorStatusDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.instructorsService.updateStatus(id, dto.status, actor);
  }

  @Get(':id/assistants')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'List delegated assistants for an instructor' })
  listAssistants(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.instructorsService.listAssistants(id, actor);
  }

  @Post(':id/assistants')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Delegate explicit permissions to an assistant' })
  delegateAssistant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DelegateAssistantDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.instructorsService.delegateAssistant(id, dto.assistantUserId, dto.permissions, actor);
  }

  @Delete(':id/assistants/:assistantUserId')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Revoke an assistant delegation' })
  revokeAssistant(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('assistantUserId', ParseUUIDPipe) assistantUserId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.instructorsService.revokeAssistant(id, assistantUserId, actor);
  }
}
