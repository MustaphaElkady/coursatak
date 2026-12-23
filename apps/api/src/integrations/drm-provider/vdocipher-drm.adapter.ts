import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { VideoAssetStatus, VideoProvider } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { SignedWatermarkPayload } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AppConfigService } from '../../config/app-config.service';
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

interface VdoCipherUploadResponse {
  videoId: string;
  clientPayload: {
    uploadLink: string;
    policy: string;
    key: string;
    'x-amz-signature': string;
    'x-amz-algorithm': string;
    'x-amz-date': string;
    'x-amz-credential': string;
  };
}

interface VdoCipherVideoInfoResponse {
  id: string;
  title?: string;
  status?: string;
  length?: number;
  upload_time?: number;
  posters?: Array<{ width?: number; height?: number; posterUrl?: string }>;
}

interface VdoCipherOtpResponse {
  otp: string;
  playbackInfo: string;
}

/**
 * Production VdoCipher REST API v3 adapter behind DrmProviderPort.
 * - Uses server-only VDOCIPHER_API_SECRET (`Authorization: Apisecret ...`).
 * - NEVER returns or logs permanent provider credentials.
 * - Issues short-lived online OTPs, persistent offline rental OTPs (`licenseRules`),
 *   provider-layer moving `rtext` watermarks, and direct S3 multipart upload credentials.
 */
@Injectable()
export class VdoCipherDrmAdapter implements DrmProviderPort {
  private readonly logger = new Logger(VdoCipherDrmAdapter.name);
  public readonly providerName = VideoProvider.VDOCIPHER;

  constructor(private readonly config: AppConfigService) {}

  private get baseUrl(): string {
    return this.config.get('VDOCIPHER_API_BASE_URL').replace(/\/+$/, '');
  }

  private get apiSecret(): string {
    const secret = this.config.get('VDOCIPHER_API_SECRET').trim();
    if (!secret) {
      throw new DomainException(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE, HttpStatus.BAD_GATEWAY, {
        message: 'DRM provider credentials are not configured on the server.',
      });
    }
    return secret;
  }

  private async requestJson<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    body?: Record<string, unknown>,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          Accept: 'application/json',
          Authorization: `Apisecret ${this.apiSecret}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err: unknown) {
      const reason = err instanceof Error ? err.message : 'Network failure';
      this.logger.error(`VdoCipher API request failed (${method} ${path}): ${reason}`);
      throw new DomainException(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE, HttpStatus.BAD_GATEWAY);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      this.logger.error(
        `VdoCipher API returned HTTP ${response.status} for ${method} ${path}: ${text.slice(0, 200)}`,
      );
      throw new DomainException(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE, HttpStatus.BAD_GATEWAY);
    }

    if (response.status === 204) {
      return {} as T;
    }

    return (await response.json()) as T;
  }

  private buildMovingWatermarkAnnotation(watermark: SignedWatermarkPayload): string {
    const line1 = `${watermark.displayName} | ${watermark.studentCode}`;
    const line2 = `${watermark.maskedPhone} | ${watermark.sessionTag}`;
    return JSON.stringify([
      {
        type: 'rtext',
        text: line1,
        alpha: '0.45',
        color: '0xFFFFFF',
        size: '14',
        interval: '5000',
        skip: '1500',
      },
      {
        type: 'rtext',
        text: line2,
        alpha: '0.40',
        color: '0xE2E8F0',
        size: '12',
        interval: '6500',
        skip: '2000',
      },
    ]);
  }

  async createUploadAuthorization(input: CreateUploadAuthInput): Promise<CreateUploadAuthResult> {
    const params = new URLSearchParams({ title: input.title });
    const folderId = this.config.get('VDOCIPHER_FOLDER_ID').trim();
    if (folderId) {
      params.set('folderId', folderId);
    }

    const res = await this.requestJson<VdoCipherUploadResponse>(
      'PUT',
      `/videos?${params.toString()}`,
    );

    if (!res.videoId || !res.clientPayload?.uploadLink) {
      this.logger.error('VdoCipher upload authorization response missing videoId or clientPayload.');
      throw new DomainException(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE, HttpStatus.BAD_GATEWAY);
    }

    // VdoCipher S3 upload policy expires in ~60 minutes; advertise 55 minutes conservatively.
    const expiresAt = new Date(Date.now() + 55 * 60 * 1000);
    const cp = res.clientPayload;

    return {
      provider: this.providerName,
      providerAssetId: res.videoId,
      uploadUrl: cp.uploadLink,
      uploadMethod: 'POST',
      uploadHeaders: {},
      uploadFields: {
        policy: cp.policy,
        key: cp.key,
        'x-amz-signature': cp['x-amz-signature'],
        'x-amz-algorithm': cp['x-amz-algorithm'],
        'x-amz-date': cp['x-amz-date'],
        'x-amz-credential': cp['x-amz-credential'],
      },
      expiresAt,
    };
  }

  async getAssetStatus(providerAssetId: string): Promise<AssetStatusResult> {
    const res = await this.requestJson<VdoCipherVideoInfoResponse>(
      'GET',
      `/videos/${encodeURIComponent(providerAssetId)}`,
    );

    const rawStatus = (res.status ?? '').trim().toLowerCase();
    let status: VideoAssetStatus;
    if (rawStatus === 'ready') {
      status = VideoAssetStatus.READY;
    } else if (rawStatus === 'pre-upload') {
      status = VideoAssetStatus.UPLOADING;
    } else if (rawStatus.includes('error') || rawStatus.includes('fail')) {
      status = VideoAssetStatus.FAILED;
    } else {
      status = VideoAssetStatus.PROCESSING;
    }

    return {
      providerAssetId,
      status,
      durationSeconds: typeof res.length === 'number' && Number.isFinite(res.length)
        ? Math.max(0, Math.round(res.length))
        : undefined,
      metadata: {
        adapter: 'VDOCIPHER',
        remoteStatus: res.status ?? null,
        drmSchemes: ['WIDEVINE', 'FAIRPLAY'],
      },
    };
  }

  async issueOnlinePlaybackAuth(
    input: IssueOnlinePlaybackInput,
  ): Promise<IssueOnlinePlaybackResult> {
    const ttl = Math.max(60, Math.min(input.ttlSeconds, 3600));
    const expiresAt = new Date(Date.now() + ttl * 1000);

    const res = await this.requestJson<VdoCipherOtpResponse>(
      'POST',
      `/videos/${encodeURIComponent(input.providerAssetId)}/otp`,
      {
        ttl,
        userId: input.studentId,
        annotate: this.buildMovingWatermarkAnnotation(input.watermark),
      },
    );

    if (!res.otp || !res.playbackInfo) {
      throw new DomainException(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE, HttpStatus.BAD_GATEWAY);
    }

    return {
      provider: this.providerName,
      expiresAt,
      providerPayload: {
        adapter: 'VDOCIPHER',
        mediaId: input.providerAssetId,
        otp: res.otp,
        playbackInfo: res.playbackInfo,
      },
    };
  }

  async issueOfflineLicenseAuth(
    input: IssueOfflineLicenseInput,
  ): Promise<IssueOfflineLicenseResult> {
    const rentalDuration = Math.max(60, Math.floor(input.rentalDurationSeconds));
    const expiresAt = new Date(Date.now() + rentalDuration * 1000);

    const res = await this.requestJson<VdoCipherOtpResponse>(
      'POST',
      `/videos/${encodeURIComponent(input.providerAssetId)}/otp`,
      {
        // OTP itself only needs to live long enough to acquire & persist the offline DRM license.
        ttl: 300,
        userId: input.studentId,
        licenseRules: JSON.stringify({
          canPersist: true,
          rentalDuration,
        }),
        annotate: this.buildMovingWatermarkAnnotation(input.watermark),
      },
    );

    if (!res.otp || !res.playbackInfo) {
      throw new DomainException(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE, HttpStatus.BAD_GATEWAY);
    }

    const providerLicenseId = `vdo_lic_${input.licenseId}`;

    return {
      provider: this.providerName,
      providerLicenseId,
      expiresAt,
      providerPayload: {
        adapter: 'VDOCIPHER',
        mediaId: input.providerAssetId,
        otp: res.otp,
        playbackInfo: res.playbackInfo,
        rentalDurationSeconds: rentalDuration,
        persistent: true,
        expiresAt: expiresAt.toISOString(),
      },
    };
  }

  async revokeLicense(providerLicenseId: string): Promise<{ revokedRemotely: boolean }> {
    // Architectural honesty: persistent Widevine/FairPlay offline licenses already persisted
    // on an air-gapped mobile device cannot receive an instantaneous server push revocation.
    // Revocation is enforced immediately server-side (blocking renewals/new licenses) and
    // locally purged via POST /api/v1/offline-licenses/sync upon next connectivity or at rental expiry.
    this.logger.log(
      `Marked offline license ${providerLicenseId} for reconnect purge & renewal block (persistent DRM offline revocation cannot push to air-gapped devices).`,
    );
    return { revokedRemotely: false };
  }

  async deleteAsset(providerAssetId: string): Promise<void> {
    const params = new URLSearchParams({ videos: providerAssetId });
    await this.requestJson<Record<string, unknown>>('DELETE', `/videos?${params.toString()}`);
  }
}
