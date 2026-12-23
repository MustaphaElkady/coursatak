import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName } from '@prisma/client';
import { IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Min } from 'class-validator';
import { SLUG_REGEX } from '@coursatak/validation';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { SubjectsService } from './subjects.service';

export class CreateSubjectDto {
  @IsString()
  @IsNotEmpty()
  nameAr!: string;

  @IsOptional()
  @IsString()
  nameEn?: string;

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
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

export class UpdateSubjectDto {
  @IsOptional()
  @IsString()
  nameAr?: string;

  @IsOptional()
  @IsString()
  nameEn?: string;

  @IsOptional()
  @IsString()
  descriptionAr?: string;

  @IsOptional()
  @IsString()
  descriptionEn?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  sortOrder?: number;
}

@ApiTags('Subjects')
@ApiBearerAuth()
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjectsService: SubjectsService) {}

  @Get()
  @ApiOperation({ summary: 'List multi-subject catalog (Chemistry and future subjects)' })
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.subjectsService.list(actor);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get subject details' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.subjectsService.findByIdOrThrow(id);
  }

  @Post()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Create a new academic subject' })
  create(@Body() dto: CreateSubjectDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.subjectsService.create(dto, actor);
  }

  @Patch(':id')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Update a subject' })
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateSubjectDto) {
    return this.subjectsService.update(id, dto);
  }
}
