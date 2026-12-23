import { Global, Module } from '@nestjs/common';
import { ATTESTATION_VERIFIER_PORT } from './attestation-verifier.port';
import { PlatformAttestationAdapter } from './platform-attestation.adapter';

@Global()
@Module({
  providers: [
    PlatformAttestationAdapter,
    {
      provide: ATTESTATION_VERIFIER_PORT,
      useExisting: PlatformAttestationAdapter,
    },
  ],
  exports: [ATTESTATION_VERIFIER_PORT],
})
export class AttestationModule {}
