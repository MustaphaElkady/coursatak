import { Injectable } from '@nestjs/common';
import {
  AttestationStatus,
  DeviceBinding,
  DevicePlatform,
  SecurityAlertEventType,
} from '@prisma/client';

export interface RiskEvaluationInput {
  existingBinding: DeviceBinding;
  attempted: {
    appInstanceId: string;
    publicKey: string;
    deviceIdHash: string;
    platform: DevicePlatform;
    deviceManufacturer?: string | null;
    deviceModel: string;
    osVersion: string;
    ipAddress: string;
    countryCode?: string | null;
  };
  attestationStatus: AttestationStatus;
  signatureValid: boolean;
  hasConcurrentActiveSession: boolean;
}

export interface RiskEvaluationResult {
  eventType: SecurityAlertEventType;
  riskScore: number;
  classification: 'POSSIBLE_REINSTALL' | 'LIKELY_SECOND_DEVICE' | 'INTEGRITY_COMPROMISE';
  signals: Record<string, unknown>;
}

/**
 * Pure server-side risk evaluator.
 * Treats a fingerprint as a heuristic signal rather than a permanent hardware proof,
 * distinguishing likely legitimate reinstalls from high-confidence second-device sharing
 * and platform integrity failures.
 */
@Injectable()
export class DeviceRiskClassifier {
  evaluate(input: RiskEvaluationInput): RiskEvaluationResult {
    const { existingBinding, attempted, attestationStatus, signatureValid, hasConcurrentActiveSession } =
      input;

    const samePlatform = existingBinding.platform === attempted.platform;
    const sameModel =
      existingBinding.deviceModel.trim().toLowerCase() ===
      attempted.deviceModel.trim().toLowerCase();
    const sameSignalHash = existingBinding.deviceIdHash === attempted.deviceIdHash;
    const sameInstanceId = existingBinding.appInstanceId === attempted.appInstanceId;
    const samePublicKey = existingBinding.publicKey === attempted.publicKey;
    const sameIp =
      Boolean(existingBinding.lastIpAddress) &&
      existingBinding.lastIpAddress === attempted.ipAddress;

    const attestationPassed =
      attestationStatus === AttestationStatus.VERIFIED_STRONG ||
      attestationStatus === AttestationStatus.VERIFIED_BASIC;

    const signals = {
      samePlatform,
      sameModel,
      sameSignalHash,
      sameInstanceId,
      samePublicKey,
      sameIp,
      attestationStatus,
      signatureValid,
      hasConcurrentActiveSession,
      existingModel: existingBinding.deviceModel,
      attemptedModel: attempted.deviceModel,
      existingOsVersion: existingBinding.osVersion,
      attemptedOsVersion: attempted.osVersion,
    };

    // 1. Explicit integrity / cryptographic tampering failure
    if (
      attestationStatus === AttestationStatus.FAILED ||
      !signatureValid ||
      (sameInstanceId && !samePublicKey)
    ) {
      return {
        eventType: SecurityAlertEventType.INTEGRITY_FAILURE,
        riskScore: 95,
        classification: 'INTEGRITY_COMPROMISE',
        signals: {
          ...signals,
          reason:
            attestationStatus === AttestationStatus.FAILED
              ? 'Platform attestation failed'
              : !signatureValid
                ? 'Invalid cryptographic installation proof'
                : 'Public key changed for existing appInstanceId',
        },
      };
    }

    // 2. High-confidence second device (different platform/model or active session running concurrently)
    if (!samePlatform || !sameModel || hasConcurrentActiveSession) {
      let score = 75;
      if (!samePlatform) score += 15;
      if (!sameModel) score += 10;
      if (hasConcurrentActiveSession) score += 10;
      if (!attestationPassed) score += 5;

      return {
        eventType: SecurityAlertEventType.SECOND_DEVICE,
        riskScore: Math.min(99, score),
        classification: 'LIKELY_SECOND_DEVICE',
        signals: {
          ...signals,
          reason: hasConcurrentActiveSession
            ? 'Concurrent active playback session on previously bound device'
            : !samePlatform
              ? 'Different mobile platform detected'
              : 'Different device model detected',
        },
      };
    }

    // 3. Same platform & same model with matching device signal hash and passing attestation -> Possible Reinstall
    if (samePlatform && sameModel && sameSignalHash && attestationPassed) {
      return {
        eventType: SecurityAlertEventType.REINSTALL,
        riskScore: sameIp ? 35 : 48,
        classification: 'POSSIBLE_REINSTALL',
        signals: {
          ...signals,
          reason:
            'Same platform, model, and server-peppered device signal with passing attestation — classified as possible reinstall for admin review.',
        },
      };
    }

    // 4. Same platform & model, but divergent signal hash or unverified attestation -> Moderate-high risk second device
    const score = sameIp ? 62 : 74;
    return {
      eventType: SecurityAlertEventType.SECOND_DEVICE,
      riskScore: score,
      classification: 'LIKELY_SECOND_DEVICE',
      signals: {
        ...signals,
        reason: 'Same model reported but installation identity and device signals diverged.',
      },
    };
  }
}
