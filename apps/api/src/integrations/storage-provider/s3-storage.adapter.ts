import { Injectable, Logger } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AppConfigService } from '../../config/app-config.service';
import { generateUuidV7 } from '../../common/utils/uuid.util';
import {
  PresignedDownloadResult,
  PresignedUploadResult,
  StorageProviderPort,
} from './storage-provider.port';

@Injectable()
export class S3StorageAdapter implements StorageProviderPort {
  private readonly logger = new Logger(S3StorageAdapter.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly defaultTtlSeconds: number;

  constructor(private readonly config: AppConfigService) {
    this.bucket = this.config.get('S3_BUCKET');
    this.defaultTtlSeconds = this.config.get('S3_SIGNED_URL_TTL_SECONDS');

    this.client = new S3Client({
      endpoint: this.config.get('S3_ENDPOINT'),
      region: this.config.get('S3_REGION'),
      forcePathStyle: this.config.get('S3_FORCE_PATH_STYLE'),
      credentials: {
        accessKeyId: this.config.get('S3_ACCESS_KEY_ID'),
        secretAccessKey: this.config.get('S3_SECRET_ACCESS_KEY'),
      },
    });
  }

  async createPresignedUploadUrl(input: {
    keyPrefix: string;
    fileName: string;
    contentType: string;
    maxBytes: number;
  }): Promise<PresignedUploadResult> {
    const safeFileName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const objectKey = `${input.keyPrefix}/${generateUuidV7()}-${safeFileName}`;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: objectKey,
      ContentType: input.contentType,
    });

    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: this.defaultTtlSeconds,
    });

    return {
      objectKey,
      uploadUrl,
      expiresAt: new Date(Date.now() + this.defaultTtlSeconds * 1000),
      headers: {
        'Content-Type': input.contentType,
      },
    };
  }

  async createPresignedReadUrl(input: {
    objectKey: string;
    ttlSeconds?: number;
    downloadFilename?: string;
  }): Promise<PresignedDownloadResult> {
    const ttl = Math.min(input.ttlSeconds ?? this.defaultTtlSeconds, 600);
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: input.objectKey,
      ...(input.downloadFilename
        ? { ResponseContentDisposition: `inline; filename="${input.downloadFilename.replace(/"/g, '')}"` }
        : {}),
    });

    const downloadUrl = await getSignedUrl(this.client, command, { expiresIn: ttl });
    return {
      objectKey: input.objectKey,
      downloadUrl,
      expiresAt: new Date(Date.now() + ttl * 1000),
    };
  }

  async deleteObject(objectKey: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
        }),
      );
    } catch (err: unknown) {
      this.logger.warn(
        `S3 deleteObject failed for ${objectKey}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
}
