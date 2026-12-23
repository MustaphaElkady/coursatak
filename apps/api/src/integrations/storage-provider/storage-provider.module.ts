import { Global, Module } from '@nestjs/common';
import { S3StorageAdapter } from './s3-storage.adapter';
import { STORAGE_PROVIDER_PORT } from './storage-provider.port';

@Global()
@Module({
  providers: [
    S3StorageAdapter,
    {
      provide: STORAGE_PROVIDER_PORT,
      useExisting: S3StorageAdapter,
    },
  ],
  exports: [STORAGE_PROVIDER_PORT],
})
export class StorageProviderModule {}
