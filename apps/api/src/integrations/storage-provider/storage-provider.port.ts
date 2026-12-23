export const STORAGE_PROVIDER_PORT = Symbol('STORAGE_PROVIDER_PORT');

export interface PresignedUploadResult {
  objectKey: string;
  uploadUrl: string;
  expiresAt: Date;
  headers: Record<string, string>;
}

export interface PresignedDownloadResult {
  objectKey: string;
  downloadUrl: string;
  expiresAt: Date;
}

export interface StorageProviderPort {
  createPresignedUploadUrl(input: {
    keyPrefix: string;
    fileName: string;
    contentType: string;
    maxBytes: number;
  }): Promise<PresignedUploadResult>;

  createPresignedReadUrl(input: {
    objectKey: string;
    ttlSeconds?: number;
    downloadFilename?: string;
  }): Promise<PresignedDownloadResult>;

  deleteObject(objectKey: string): Promise<void>;
}
