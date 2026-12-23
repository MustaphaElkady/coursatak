import { VideoAssetStatus, VideoProvider } from '@prisma/client';
import { SignedWatermarkPayload } from '@coursatak/shared-types';

export const DRM_PROVIDER_PORT = Symbol('DRM_PROVIDER_PORT');

export interface CreateUploadAuthInput {
  assetId: string;
  title: string;
  instructorId: string;
}

export interface CreateUploadAuthResult {
  provider: VideoProvider;
  providerAssetId: string;
  uploadUrl: string;
  uploadMethod: 'PUT' | 'POST';
  uploadHeaders: Record<string, string>;
  uploadFields?: Record<string, string>;
  expiresAt: Date;
}

export interface AssetStatusResult {
  providerAssetId: string;
  status: VideoAssetStatus;
  durationSeconds?: number;
  metadata?: Record<string, unknown>;
}

export interface IssueOnlinePlaybackInput {
  providerAssetId: string;
  studentId: string;
  sessionId: string;
  ttlSeconds: number;
  watermark: SignedWatermarkPayload;
}

export interface IssueOnlinePlaybackResult {
  provider: VideoProvider;
  expiresAt: Date;
  providerPayload: Record<string, unknown>;
}

export interface IssueOfflineLicenseInput {
  providerAssetId: string;
  studentId: string;
  deviceBindingId: string;
  licenseId: string;
  rentalDurationSeconds: number;
  watermark: SignedWatermarkPayload;
}

export interface IssueOfflineLicenseResult {
  provider: VideoProvider;
  providerLicenseId: string;
  expiresAt: Date;
  providerPayload: Record<string, unknown>;
}

export interface DrmProviderPort {
  readonly providerName: VideoProvider;
  createUploadAuthorization(input: CreateUploadAuthInput): Promise<CreateUploadAuthResult>;
  getAssetStatus(providerAssetId: string): Promise<AssetStatusResult>;
  issueOnlinePlaybackAuth(input: IssueOnlinePlaybackInput): Promise<IssueOnlinePlaybackResult>;
  issueOfflineLicenseAuth(input: IssueOfflineLicenseInput): Promise<IssueOfflineLicenseResult>;
  revokeLicense(providerLicenseId: string): Promise<{ revokedRemotely: boolean }>;
  deleteAsset(providerAssetId: string): Promise<void>;
}
