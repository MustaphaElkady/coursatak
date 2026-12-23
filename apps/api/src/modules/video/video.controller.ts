import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RoleName, WatermarkEventType } from '@prisma/client';
import { IsEnum, IsNotEmpty, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';
import { API_HEADERS } from '@coursatak/api-contracts';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequireBoundDevice } from '../../common/decorators/require-bound-device.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { VideoService } from './video.service';

export class RequestVideoUploadAuthDto {
  @IsString()
  @IsNotEmpty()
  title!: string;

  @IsOptional()
  @IsUUID()
  instructorId?: string;
}

export class RecordWatermarkEventDto {
  @IsEnum(WatermarkEventType)
  eventType!: WatermarkEventType;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}

@ApiTags('Video Assets & Protected Playback Authorization')
@ApiBearerAuth()
@Controller('video')
export class VideoController {
  constructor(private readonly videoService: VideoService) {}

  @Post('assets/upload-authorization')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Request short-lived DRM provider video upload authorization' })
  createUploadAuth(
    @Body() dto: RequestVideoUploadAuthDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.videoService.createUploadAuthorization(dto, actor);
  }

  @Post('assets/:id/complete-upload')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Finalize video upload and sync DRM transcoding status' })
  completeUpload(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.videoService.completeUpload(id, actor);
  }

  @Get('assets')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR, RoleName.ASSISTANT)
  @ApiOperation({ summary: 'List owned DRM video assets' })
  listAssets(@CurrentUser() actor: AuthenticatedUser) {
    return this.videoService.listAssets(actor);
  }

  @Get('assets/:id/status')
  @Roles(RoleName.SUPER_ADMIN, RoleName.ADMIN, RoleName.INSTRUCTOR)
  @ApiOperation({ summary: 'Sync and inspect video asset DRM processing status' })
  syncStatus(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() actor: AuthenticatedUser) {
    return this.videoService.syncAssetStatus(id, actor);
  }

  @Post('lessons/:lessonId/online-authorization')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Authorize short-lived online DRM playback + server-signed watermark (enforces all 3 gates)' })
  authorizeOnline(
    @Param('lessonId', ParseUUIDPipe) lessonId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.videoService.authorizeOnlinePlayback(lessonId, actor, appInstanceId);
  }

  @Post('sessions/:sessionId/heartbeat')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Revalidate entitlements during active online playback session' })
  heartbeat(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Headers(API_HEADERS.APP_INSTANCE_ID) appInstanceId?: string,
  ) {
    return this.videoService.heartbeatSession(sessionId, actor, appInstanceId);
  }

  @Post('sessions/:sessionId/end')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'End playback session cleanly' })
  endSession(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.videoService.endSession(sessionId, actor);
  }

  @Post('sessions/:sessionId/watermark-events')
  @Roles(RoleName.STUDENT)
  @RequireBoundDevice()
  @ApiOperation({ summary: 'Append playback watermark or capture-detection telemetry' })
  watermarkEvent(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() dto: RecordWatermarkEventDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.videoService.recordWatermarkEvent(
      sessionId,
      dto.eventType,
      dto.metadata ?? {},
      actor,
    );
  }
}
