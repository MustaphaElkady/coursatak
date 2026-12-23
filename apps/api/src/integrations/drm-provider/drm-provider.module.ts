import { Global, Logger, Module } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service';
import { DRM_PROVIDER_PORT, DrmProviderPort } from './drm-provider.port';
import { PlaceholderDrmAdapter } from './placeholder-drm.adapter';
import { VdoCipherDrmAdapter } from './vdocipher-drm.adapter';

@Global()
@Module({
  providers: [
    PlaceholderDrmAdapter,
    VdoCipherDrmAdapter,
    {
      provide: DRM_PROVIDER_PORT,
      inject: [AppConfigService, PlaceholderDrmAdapter, VdoCipherDrmAdapter],
      useFactory: (
        config: AppConfigService,
        placeholder: PlaceholderDrmAdapter,
        vdoCipher: VdoCipherDrmAdapter,
      ): DrmProviderPort => {
        const provider = config.get('DRM_PROVIDER');
        const logger = new Logger('DrmProviderModule');
        if (provider === 'VDOCIPHER') {
          logger.log('Active DRM provider adapter: VdoCipherDrmAdapter');
          return vdoCipher;
        }
        logger.log(`Active DRM provider adapter: PlaceholderDrmAdapter (configured=${provider})`);
        return placeholder;
      },
    },
  ],
  exports: [DRM_PROVIDER_PORT],
})
export class DrmProviderModule {}
