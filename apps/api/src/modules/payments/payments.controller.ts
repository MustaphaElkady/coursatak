import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaymentVerificationStatus, RoleName } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumberString,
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
import { PaymentsService } from './payments.service';

export class ReceiptUploadUrlDto {
  @IsString()
  @IsNotEmpty()
  fileName!: string;

  @IsString()
  @IsNotEmpty()
  contentType!: string;
}

export class SubmitPaymentDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsNumberString()
  amount!: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsString()
  @IsNotEmpty()
  paymentMethod!: string;

  @IsString()
  @IsNotEmpty()
  reference!: string;

  @IsOptional()
  @IsString()
  receiptStorageKey?: string;
}

export class ListPaymentsQueryDto {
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
  studentId?: string;

  @IsOptional()
  @IsEnum(PaymentVerificationStatus)
  verificationStatus?: PaymentVerificationStatus;

  @IsOptional()
  @IsString()
  reference?: string;
}

export class VerifyPaymentDto {
  @IsEnum(PaymentVerificationStatus)
  verificationStatus!: PaymentVerificationStatus;

  @IsOptional()
  @IsString()
  note?: string;
}

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Post('receipt-upload-url')
  @Roles(RoleName.STUDENT, RoleName.ADMIN, RoleName.SUPER_ADMIN)
  @ApiOperation({ summary: 'Generate pre-signed S3 upload URL for payment receipt image/PDF' })
  receiptUploadUrl(@Body() dto: ReceiptUploadUrlDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.paymentsService.createReceiptUploadUrl(dto.fileName, dto.contentType, actor);
  }

  @Post()
  @Roles(RoleName.STUDENT, RoleName.ADMIN, RoleName.SUPER_ADMIN)
  @ApiOperation({ summary: 'Submit manual payment record for administrative verification' })
  submit(@Body() dto: SubmitPaymentDto, @CurrentUser() actor: AuthenticatedUser) {
    return this.paymentsService.submitPayment(dto, actor);
  }

  @Get()
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'List payment records for manual verification' })
  async list(@Query() query: ListPaymentsQueryDto) {
    const { items, pagination } = await this.paymentsService.list(query);
    return withMeta(items, { pagination });
  }

  @Get('me')
  @Roles(RoleName.STUDENT)
  @ApiOperation({ summary: 'List own submitted payment records' })
  listMine(@CurrentUser() user: AuthenticatedUser) {
    return this.paymentsService.listForStudent(user.id);
  }

  @Patch(':id/verify')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN)
  @ApiOperation({ summary: 'Verify or reject a manual payment record' })
  verify(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VerifyPaymentDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.paymentsService.verifyPayment(id, dto.verificationStatus, dto.note, actor);
  }
}
