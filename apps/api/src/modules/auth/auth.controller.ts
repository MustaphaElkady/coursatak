import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DevicePlatform } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Request } from 'express';
import { E164_PHONE_REGEX } from '@coursatak/validation';
import { ClientIp } from '../../common/decorators/client-ip.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { AuthService } from './auth.service';

export class RegisterStudentDto {
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @IsString()
  @Matches(E164_PHONE_REGEX, { message: 'phone must be in valid E.164 format (e.g. +201012345678)' })
  phone!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  password!: string;

  @IsString()
  @IsNotEmpty()
  university!: string;

  @IsOptional()
  @IsString()
  faculty?: string;

  @IsString()
  @IsNotEmpty()
  academicYear!: string;
}

export class LoginDeviceContextDto {
  @IsString()
  @IsNotEmpty()
  appInstanceId!: string;

  @IsString()
  @IsNotEmpty()
  publicKey!: string;

  @IsEnum(DevicePlatform)
  platform!: DevicePlatform;

  @IsOptional()
  @IsString()
  deviceManufacturer?: string;

  @IsString()
  @IsNotEmpty()
  deviceModel!: string;

  @IsString()
  @IsNotEmpty()
  osVersion!: string;

  @IsOptional()
  @IsString()
  vendorSignal?: string;

  @IsOptional()
  @IsString()
  attestationToken?: string;

  @IsString()
  @IsNotEmpty()
  challengeId!: string;

  @IsString()
  @IsNotEmpty()
  signature!: string;

  @IsOptional()
  @IsString()
  countryCode?: string;
}

export class LoginDto {
  @IsString()
  @IsNotEmpty()
  identifier!: string;

  @IsString()
  @IsNotEmpty()
  password!: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => LoginDeviceContextDto)
  deviceContext?: LoginDeviceContextDto;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty()
  refreshToken!: string;
}

export class PasswordResetRequestDto {
  @IsString()
  @IsNotEmpty()
  identifier!: string;
}

export class PasswordResetConfirmDto {
  @IsString()
  @IsNotEmpty()
  token!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  newPassword!: string;
}

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Post('students/register')
  @ApiOperation({ summary: 'Register a new student account (status defaults to PENDING)' })
  registerStudent(
    @Body() dto: RegisterStudentDto,
    @ClientIp() ip: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.registerStudent(dto, ip, req.requestId ?? '');
  }

  @Public()
  @Post('challenge')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Issue one-time cryptographic device login challenge nonce' })
  issueChallenge() {
    return this.authService.issueLoginChallenge();
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate student, instructor, or admin (enforces single-device binding for students)' })
  login(
    @Body() dto: LoginDto,
    @ClientIp() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.login(dto, ip, userAgent ?? null, req.requestId ?? '');
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue fresh access token (with reuse detection)' })
  refresh(
    @Body() dto: RefreshTokenDto,
    @ClientIp() ip: string,
    @Headers('user-agent') userAgent: string | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.refresh(dto.refreshToken, ip, userAgent ?? null, req.requestId ?? '');
  }

  @ApiBearerAuth()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Logout current session and revoke refresh token family' })
  logout(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logout(user);
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active sessions for the current user' })
  logoutAll(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.logoutAll(user);
  }

  @ApiBearerAuth()
  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile, roles, and active device binding' })
  getMe(@CurrentUser() user: AuthenticatedUser) {
    return this.authService.getMe(user.id);
  }

  @Public()
  @Post('password-reset/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request password reset token (generic anti-enumeration response)' })
  requestReset(
    @Body() dto: PasswordResetRequestDto,
    @ClientIp() ip: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.requestPasswordReset(dto.identifier, ip, req.requestId ?? '');
  }

  @Public()
  @Post('password-reset/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm password reset and revoke all active sessions' })
  confirmReset(
    @Body() dto: PasswordResetConfirmDto,
    @ClientIp() ip: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.authService.confirmPasswordReset(
      dto.token,
      dto.newPassword,
      ip,
      req.requestId ?? '',
    );
  }

  @ApiBearerAuth()
  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password for authenticated user' })
  changePassword(@CurrentUser() user: AuthenticatedUser, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(user, dto.currentPassword, dto.newPassword);
  }
}
