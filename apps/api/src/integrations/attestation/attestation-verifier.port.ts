import { AttestationStatus, DevicePlatform } from '@prisma/client';

export const ATTESTATION_VERIFIER_PORT = Symbol('ATTESTATION_VERIFIER_PORT');

export interface VerifyAttestationInput {
  platform: DevicePlatform;
  attestationToken?: string | null;
  challengeNonce: string;
  appInstanceId: string;
}

export interface VerifyAttestationResult {
  status: AttestationStatus;
  provider: string;
  metadata: Record<string, unknown>;
}

export interface AttestationVerifierPort {
  verify(input: VerifyAttestationInput): Promise<VerifyAttestationResult>;
}
