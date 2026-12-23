import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma, VideoAssetStatus, WatermarkEventType } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { generateUuidV7 } from '../../common/utils/uuid.util';
import { PrismaService } from '../../database/prisma.service';
import { DRM_PROVIDER_PORT, DrmProviderPort } from '../../integrations/drm-provider/drm-provider.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';
import { EntitlementVerificationService } from '../enrollments/entitlement-verification.service';
import { OwnershipService } from '../instructors/ownership.service';
import { SettingsService } from '../settings/settings.service';
import { WatermarkBuilderService } from './watermark-builder.service';

@Injectable()
export class VideoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ownership: OwnershipService,
    private readonly entitlement: EntitlementVerificationService,
    private readonly settingsService: SettingsService,
    private readonly auditLogs: AuditLogsService,
    private readonly watermarkBuilder: WatermarkBuilderService,
    @Inject(DRM_PROVIDER_PORT)
    private readonly drmProvider: DrmProviderPort,
  ) {}

  async createUploadAuthorization(
    input: { title: string; instructorId?: string },
    actor: AuthenticatedUser,
  ) {
    const isAdmin = this.ownership.isAdmin(actor);
    const instructorId = isAdmin ? input.instructorId ?? actor.instructorId : actor.instructorId;

    if (!instructorId) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST, {
        message: 'instructorId is required.',
      });
    }
    if (!isAdmin && input.instructorId && input.instructorId !== actor.instructorId) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
    }

    const tempAssetId = generateUuidV7();
    const uploadAuth = await this.drmProvider.createUploadAuthorization({
      assetId: tempAssetId,
      title: input.title.trim(),
      instructorId,
    });

    const asset = await this.prisma.$transaction(async (tx) => {
      const created = await tx.videoAsset.create({
        data: {
          id: tempAssetId,
          instructorId,
          provider: uploadAuth.provider,
          providerAssetId: uploadAuth.providerAssetId,
          title: input.title.trim(),
          status: VideoAssetStatus.UPLOADING,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'VIDEO_ASSET_UPLOAD_AUTHORIZED',
          targetType: 'VIDEO_ASSET',
          targetId: created.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: { provider: uploadAuth.provider, providerAssetId: uploadAuth.providerAssetId },
        },
        tx,
      );

      return created;
    });

    return {
      asset,
      upload: {
        uploadUrl: uploadAuth.uploadUrl,
        uploadMethod: uploadAuth.uploadMethod,
        uploadHeaders: uploadAuth.uploadHeaders,
        ...(uploadAuth.uploadFields ? { uploadFields: uploadAuth.uploadFields } : {}),
        expiresAt: uploadAuth.expiresAt,
      },
    };
  }

  async completeUpload(assetId: string, actor: AuthenticatedUser) {
    const asset = await this.prisma.videoAsset.findUnique({ where: { id: assetId } });
    if (!asset) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageInstructorResources(actor, asset.instructorId);

    const statusResult = await this.drmProvider.getAssetStatus(asset.providerAssetId);
    return this.prisma.videoAsset.update({
      where: { id: asset.id },
      data: {
        status: statusResult.status,
        ...(statusResult.durationSeconds !== undefined
          ? { durationSeconds: statusResult.durationSeconds }
          : {}),
        ...(statusResult.metadata
          ? { providerMetadata: statusResult.metadata as Prisma.InputJsonValue }
          : {}),
      },
    });
  }

  async listAssets(actor: AuthenticatedUser) {
    const allowed = await this.ownership.resolveAllowedInstructorIdsForRead(actor);
    if (allowed !== 'ALL' && allowed.length === 0) {
      throw new DomainException(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP, HttpStatus.FORBIDDEN);
    }

    return this.prisma.videoAsset.findMany({
      where: allowed === 'ALL' ? {} : { instructorId: { in: allowed } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async syncAssetStatus(assetId: string, actor: AuthenticatedUser) {
    const asset = await this.prisma.videoAsset.findUnique({ where: { id: assetId } });
    if (!asset) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    await this.ownership.assertCanManageInstructorResources(actor, asset.instructorId);

    const remote = await this.drmProvider.getAssetStatus(asset.providerAssetId);
    return this.prisma.videoAsset.update({
      where: { id: asset.id },
      data: {
        status: remote.status,
        ...(remote.durationSeconds !== undefined
          ? { durationSeconds: remote.durationSeconds }
          : {}),
        ...(remote.metadata ? { providerMetadata: remote.metadata as Prisma.InputJsonValue } : {}),
      },
    });
  }

  /**
   * Three-Gate Protected Online Video Playback Authorization.
   * Never exposes permanent DRM provider credentials to clients.
   */
  async authorizeOnlinePlayback(
    lessonId: string,
    actor: AuthenticatedUser,
    appInstanceId?: string,
  ) {
    const lesson = await this.prisma.lesson.findFirst({
      where: { id: lessonId, deletedAt: null },
      include: {
        section: { include: { course: true } },
        videoAsset: true,
      },
    });

    if (!lesson) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    // Enforce ALL 3 security gates + open alert check
    const { deviceBinding } = await this.entitlement.verifyStudentCourseAccess({
      actor,
      courseId: lesson.section.courseId,
      appInstanceId,
      checkOpenSecurityAlerts: true,
    });

    if (!lesson.videoAsset || lesson.videoAsset.status !== VideoAssetStatus.READY) {
      throw new DomainException(ApiErrorCode.VIDEO_ASSET_NOT_READY, HttpStatus.CONFLICT);
    }

    const [student, policy] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: actor.id },
        select: {
          id: true,
          fullName: true,
          phone: true,
          studentProfile: { select: { studentCode: true } },
        },
      }),
      this.settingsService.getActiveSecurityPolicy(),
    ]);

    const sessionId = generateUuidV7();
    const sessionTag = `SES-${sessionId.slice(-8).toUpperCase()}`;
    const ttlSeconds = policy.onlineAuthTtlSeconds;
    const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

    const watermark = this.watermarkBuilder.buildSignedWatermark({
      displayName: student.fullName,
      phone: student.phone,
      studentCode: student.studentProfile?.studentCode ?? student.id.slice(0, 8),
      sessionTag,
      expiresAt,
      maskPhone: policy.maskWatermarkPhone,
    });

    const providerAuth = await this.drmProvider.issueOnlinePlaybackAuth({
      providerAssetId: lesson.videoAsset.providerAssetId,
      studentId: student.id,
      sessionId,
      ttlSeconds,
      watermark,
    });

    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      // Single concurrent online stream per student: close any prior open online sessions
      await tx.playbackSession.updateMany({
        where: { studentId: student.id, isOffline: false, endedAt: null },
        data: { endedAt: now, terminationReason: 'SUPERSEDED_BY_NEW_SESSION' },
      });

      await tx.playbackSession.create({
        data: {
          id: sessionId,
          studentId: student.id,
          lessonId: lesson.id,
          deviceBindingId: deviceBinding.id,
          isOffline: false,
          ipAddress: actor.ipAddress,
          watermarkSessionTag: sessionTag,
        },
      });
    });

    return {
      sessionId,
      lessonId: lesson.id,
      lessonTitleAr: lesson.titleAr,
      lessonTitleEn: lesson.titleEn,
      mediaId: lesson.videoAsset.providerAssetId,
      provider: providerAuth.provider,
      providerPayload: providerAuth.providerPayload,
      expiresAt: providerAuth.expiresAt,
      watermark,
    };
  }

  async heartbeatSession(sessionId: string, actor: AuthenticatedUser, appInstanceId?: string) {
    const session = await this.prisma.playbackSession.findUnique({
      where: { id: sessionId },
      include: { lesson: { include: { section: true } } },
    });

    if (!session || session.studentId !== actor.id) {
      throw new DomainException(ApiErrorCode.VIDEO_SESSION_INVALID, HttpStatus.NOT_FOUND);
    }

    if (session.endedAt !== null) {
      return { status: 'TERMINATE', reason: session.terminationReason ?? 'SESSION_ENDED' };
    }

    try {
      await this.entitlement.verifyStudentCourseAccess({
        actor,
        courseId: session.lesson.section.courseId,
        appInstanceId,
        checkOpenSecurityAlerts: true,
      });
    } catch (err: unknown) {
      const reason = err instanceof DomainException ? err.code : 'ENTITLEMENT_REVOKED';
      await this.prisma.playbackSession.update({
        where: { id: session.id },
        data: { endedAt: new Date(), terminationReason: reason },
      });
      return { status: 'TERMINATE', reason };
    }

    await this.prisma.playbackSession.update({
      where: { id: session.id },
      data: { lastHeartbeatAt: new Date() },
    });

    return { status: 'CONTINUE' };
  }

  async endSession(sessionId: string, actor: AuthenticatedUser) {
    const session = await this.prisma.playbackSession.findUnique({ where: { id: sessionId } });
    if (!session || session.studentId !== actor.id) {
      throw new DomainException(ApiErrorCode.VIDEO_SESSION_INVALID, HttpStatus.NOT_FOUND);
    }
    await this.prisma.playbackSession.update({
      where: { id: session.id },
      data: { endedAt: session.endedAt ?? new Date(), terminationReason: 'USER_STOPPED' },
    });
    return { ended: true };
  }

  async recordWatermarkEvent(
    sessionId: string,
    eventType: WatermarkEventType,
    metadata: Record<string, unknown>,
    actor: AuthenticatedUser,
  ) {
    const session = await this.prisma.playbackSession.findUnique({ where: { id: sessionId } });
    if (!session || session.studentId !== actor.id) {
      throw new DomainException(ApiErrorCode.VIDEO_SESSION_INVALID, HttpStatus.NOT_FOUND);
    }

    const event = await this.prisma.watermarkEvent.create({
      data: {
        studentId: actor.id,
        sessionId: session.id,
        eventType,
        metadata: metadata as Prisma.InputJsonValue,
      },
    });

    if (
      eventType === WatermarkEventType.CAPTURE_DETECTED ||
      eventType === WatermarkEventType.TAMPER_DETECTED
    ) {
      await this.auditLogs.record({
        actorId: actor.id,
        actorRoles: actor.roles,
        action: `WATERMARK_${eventType}`,
        targetType: 'PLAYBACK_SESSION',
        targetId: session.id,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        metadata: { lessonId: session.lessonId, ...metadata } as Prisma.InputJsonValue,
      });
    }

    return event;
  }
}
