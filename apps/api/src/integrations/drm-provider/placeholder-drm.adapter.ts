import { Injectable, Logger } from '@nestjs/common';
import { VideoAssetStatus, VideoProvider } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import { hmacSha256Hex } from '../../common/utils/crypto.util';
import { generateUuidV7 } from '../../common/utils/uuid.util';
import {
  AssetStatusResult,
  CreateUploadAuthInput,
  CreateUploadAuthResult,
  DrmProviderPort,
  IssueOfflineLicenseInput,
  IssueOfflineLicenseResult,
  IssueOnlinePlaybackInput,
  IssueOnlinePlaybackResult,
} from './drm-provider.port';

/**
 * Phase 1 deterministic placeholder DRM adapter behind DrmProviderPort.
 * Never exposes permanent secrets; issues HMAC-signed opaque tokens strictly
 * scoped to (asset, student, session/device, expiry). Replaced by VdoCipherDrmAdapter in Phase 4.
 */
@Injectable()
export class PlaceholderDrmAdapter implements DrmProviderPort {
  private readonly logger = new Logger(PlaceholderDrmAdapter.name);
  public readonly providerName = VideoProvider.PLACEHOLDER;

  constructor(private readonly config: AppConfigService) {}

  async createUploadAuthorization(input: CreateUploadAuthInput): Promise<CreateUploadAuthResult> {
    const providerAssetId = `ph_asset_${generateUuidV7()}`;
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const token = hmacSha256Hex(
      this.config.get('JWT_ACCESS_SECRET'),
      `upload:${providerAssetId}:${input.instructorId}:${expiresAt.toISOString()}`,
    );

    return {
      provider: this.providerName,
      providerAssetId,
      uploadUrl: `https://placeholder-drm.invalid/upload/${providerAssetId}`,
      uploadMethod: 'PUT',
      uploadHeaders: {
        'x-upload-token': token,
      },
      expiresAt,
    };
  }

  async getAssetStatus(providerAssetId: string): Promise<AssetStatusResult> {
    return {
      providerAssetId,
      status: VideoAssetStatus.READY,
      durationSeconds: 1800,
      metadata: {
        adapter: 'PLACEHOLDER',
        drmSchemes: ['WIDEVINE_PLACEHOLDER', 'FAIRPLAY_PLACEHOLDER'],
      },
    };
  }

  async issueOnlinePlaybackAuth(
    input: IssueOnlinePlaybackInput,
  ): Promise<IssueOnlinePlaybackResult> {
    const expiresAt = new Date(Date.now() + input.ttlSeconds * 1000);
    const otp = hmacSha256Hex(
      this.config.get('WATERMARK_SIGNING_SECRET'),
      `online:${input.providerAssetId}:${input.studentId}:${input.sessionId}:${expiresAt.toISOString()}`,
    );

    return {
      provider: this.providerName,
      expiresAt,
      providerPayload: {
        adapter: 'PLACEHOLDER',
        mediaId: input.providerAssetId,
        otp,
        playbackInfo: Buffer.from(
          JSON.stringify({
            videoId: input.providerAssetId,
            sessionId: input.sessionId,
            expiresAt: expiresAt.toISOString(),
          }),
          'utf8',
        ).toString('base64'),
      },
    };
  }

  async issueOfflineLicenseAuth(
    input: IssueOfflineLicenseInput,
  ): Promise<IssueOfflineLicenseResult> {
    const expiresAt = new Date(Date.now() + input.rentalDurationSeconds * 1000);
    const providerLicenseId = `ph_lic_${generateUuidV7()}`;
    const offlineOtp = hmacSha256Hex(
      this.config.get('WATERMARK_SIGNING_SECRET'),
      `offline:${providerLicenseId}:${input.providerAssetId}:${input.studentId}:${input.deviceBindingId}:${expiresAt.toISOString()}`,
    );

    return {
      provider: this.providerName,
      providerLicenseId,
      expiresAt,
      providerPayload: {
        adapter: 'PLACEHOLDER',
        mediaId: input.providerAssetId,
        providerLicenseId,
        otp: offlineOtp,
        offlineOtp,
        playbackInfo: Buffer.from(
          JSON.stringify({
            videoId: input.providerAssetId,
            licenseId: providerLicenseId,
            expiresAt: expiresAt.toISOString(),
          }),
          'utf8',
        ).toString('base64'),
        rentalDurationSeconds: input.rentalDurationSeconds,
        persistent: true,
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  async revokeLicense(providerLicenseId: string): Promise<{ revokedRemotely: boolean }> {
    this.logger.log(`Placeholder DRM revoke invoked for license ${providerLicenseId}`);
    return { revokedRemotely: true };
  }

  async deleteAsset(providerAssetId: string): Promise<void> {
    this.logger.log(`Placeholder DRM asset delete invoked for ${providerAssetId}`);
  }
}
