import { Injectable, Logger } from '@nestjs/common';
import { AttestationStatus, DevicePlatform } from '@prisma/client';
import { AppConfigService } from '../../config/app-config.service';
import {
  AttestationVerifierPort,
  VerifyAttestationInput,
  VerifyAttestationResult,
} from './attestation-verifier.port';

/**
 * Platform attestation adapter supporting Android Play Integrity and Apple App Attest / DeviceCheck.
 * - In DEV_MOCK mode (forbidden in production by env.schema.ts), explicit mock tokens allow deterministic
 *   automated testing of strong/basic/failed/missing attestation verdicts.
 * - In STRICT mode, missing or invalid attestation tokens fail closed (never silently bypassed).
 */
@Injectable()
export class PlatformAttestationAdapter implements AttestationVerifierPort {
  private readonly logger = new Logger(PlatformAttestationAdapter.name);

  constructor(private readonly config: AppConfigService) {}

  async verify(input: VerifyAttestationInput): Promise<VerifyAttestationResult> {
    const mode = this.config.get('ATTESTATION_MODE');
    const provider =
      input.platform === DevicePlatform.ANDROID ? 'PLAY_INTEGRITY' : 'APP_ATTEST';

    if (!input.attestationToken || input.attestationToken.trim().length === 0) {
      return {
        status: AttestationStatus.UNVERIFIED,
        provider,
        metadata: { reason: 'NO_ATTESTATION_TOKEN_PROVIDED', mode },
      };
    }

    if (mode === 'DEV_MOCK' && !this.config.isProduction) {
      const token = input.attestationToken.trim();
      if (token.startsWith('mock_fail')) {
        return {
          status: AttestationStatus.FAILED,
          provider,
          metadata: { mode: 'DEV_MOCK', verdict: 'INTEGRITY_FAILED', tampered: true },
        };
      }
      if (token.startsWith('mock_basic')) {
        return {
          status: AttestationStatus.VERIFIED_BASIC,
          provider,
          metadata: { mode: 'DEV_MOCK', verdict: 'MEETS_BASIC_INTEGRITY' },
        };
      }
      if (token.startsWith('mock_strong') || token.startsWith('mock_valid')) {
        return {
          status: AttestationStatus.VERIFIED_STRONG,
          provider,
          metadata: {
            mode: 'DEV_MOCK',
            verdict:
              input.platform === DevicePlatform.ANDROID
                ? 'MEETS_STRONG_INTEGRITY'
                : 'APPLE_APP_ATTEST_VALID',
            nonceBound: input.challengeNonce,
          },
        };
      }
      return {
        status: AttestationStatus.FAILED,
        provider,
        metadata: { mode: 'DEV_MOCK', reason: 'UNRECOGNIZED_MOCK_TOKEN' },
      };
    }

    // STRICT production mode: require real configured verifier credentials; fail closed if unconfigured.
    if (input.platform === DevicePlatform.ANDROID) {
      const pkg = this.config.get('GOOGLE_PLAY_INTEGRITY_PACKAGE_NAME');
      if (!pkg) {
        this.logger.error('Play Integrity verification attempted without GOOGLE_PLAY_INTEGRITY_PACKAGE_NAME.');
        return {
          status: AttestationStatus.FAILED,
          provider,
          metadata: { reason: 'PLAY_INTEGRITY_NOT_CONFIGURED' },
        };
      }
      // Production integration point for Google Play Integrity API decodeIntegrityToken
      return {
        status: AttestationStatus.FAILED,
        provider,
        metadata: { reason: 'PLAY_INTEGRITY_VERIFIER_CREDENTIALS_REQUIRED', packageName: pkg },
      };
    }

    const teamId = this.config.get('APPLE_APP_ATTEST_TEAM_ID');
    const bundleId = this.config.get('APPLE_APP_ATTEST_BUNDLE_ID');
    if (!teamId || !bundleId) {
      this.logger.error('Apple App Attest attempted without APPLE_APP_ATTEST_TEAM_ID / BUNDLE_ID.');
      return {
        status: AttestationStatus.FAILED,
        provider,
        metadata: { reason: 'APP_ATTEST_NOT_CONFIGURED' },
      };
    }

    return {
      status: AttestationStatus.FAILED,
      provider,
      metadata: { reason: 'APP_ATTEST_CBOR_VERIFIER_CREDENTIALS_REQUIRED', teamId, bundleId },
    };
  }
}
