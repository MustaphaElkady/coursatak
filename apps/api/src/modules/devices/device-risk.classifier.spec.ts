import { AttestationStatus, DeviceBinding, DeviceBindingStatus, DevicePlatform, SecurityAlertEventType } from '@prisma/client';
import { DeviceRiskClassifier } from './device-risk.classifier';

describe('DeviceRiskClassifier', () => {
  const classifier = new DeviceRiskClassifier();

  const baseBinding: DeviceBinding = {
    id: '019b0000-0000-7000-8000-000000000001',
    studentId: '019b0000-0000-7000-8000-000000000002',
    deviceIdHash: 'same-peppered-signal-hash',
    appInstanceId: 'inst-original-1',
    publicKey: '-----BEGIN PUBLIC KEY-----\nORIG\n-----END PUBLIC KEY-----',
    platform: DevicePlatform.ANDROID,
    deviceManufacturer: 'Samsung',
    deviceModel: 'SM-S928B',
    osVersion: '14',
    attestationStatus: AttestationStatus.VERIFIED_STRONG,
    attestationProvider: 'PLAY_INTEGRITY',
    attestationMetadata: null,
    status: DeviceBindingStatus.ACTIVE,
    firstBoundAt: new Date(),
    lastSeenAt: new Date(),
    lastIpAddress: '197.55.10.1',
    revokedAt: null,
    revokedById: null,
    revokeReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  it('classifies same platform, same model, matching signal hash, and passing attestation as POSSIBLE_REINSTALL', () => {
    const result = classifier.evaluate({
      existingBinding: baseBinding,
      attempted: {
        appInstanceId: 'inst-reinstalled-2',
        publicKey: '-----BEGIN PUBLIC KEY-----\nNEW\n-----END PUBLIC KEY-----',
        deviceIdHash: 'same-peppered-signal-hash',
        platform: DevicePlatform.ANDROID,
        deviceManufacturer: 'Samsung',
        deviceModel: 'SM-S928B',
        osVersion: '14',
        ipAddress: '197.55.10.1',
      },
      attestationStatus: AttestationStatus.VERIFIED_STRONG,
      signatureValid: true,
      hasConcurrentActiveSession: false,
    });

    expect(result.eventType).toBe(SecurityAlertEventType.REINSTALL);
    expect(result.classification).toBe('POSSIBLE_REINSTALL');
    expect(result.riskScore).toBeLessThanOrEqual(55);
  });

  it('classifies different device model or platform as high-risk SECOND_DEVICE', () => {
    const result = classifier.evaluate({
      existingBinding: baseBinding,
      attempted: {
        appInstanceId: 'inst-other-phone',
        publicKey: '-----BEGIN PUBLIC KEY-----\nOTHER\n-----END PUBLIC KEY-----',
        deviceIdHash: 'different-hash',
        platform: DevicePlatform.IOS,
        deviceManufacturer: 'Apple',
        deviceModel: 'iPhone 15 Pro',
        osVersion: '18.1',
        ipAddress: '41.44.12.9',
      },
      attestationStatus: AttestationStatus.VERIFIED_STRONG,
      signatureValid: true,
      hasConcurrentActiveSession: false,
    });

    expect(result.eventType).toBe(SecurityAlertEventType.SECOND_DEVICE);
    expect(result.classification).toBe('LIKELY_SECOND_DEVICE');
    expect(result.riskScore).toBeGreaterThanOrEqual(85);
  });

  it('classifies concurrent active playback session as SECOND_DEVICE even on same model', () => {
    const result = classifier.evaluate({
      existingBinding: baseBinding,
      attempted: {
        appInstanceId: 'inst-concurrent-2',
        publicKey: '-----BEGIN PUBLIC KEY-----\nCONC\n-----END PUBLIC KEY-----',
        deviceIdHash: 'same-peppered-signal-hash',
        platform: DevicePlatform.ANDROID,
        deviceManufacturer: 'Samsung',
        deviceModel: 'SM-S928B',
        osVersion: '14',
        ipAddress: '197.55.10.2',
      },
      attestationStatus: AttestationStatus.VERIFIED_STRONG,
      signatureValid: true,
      hasConcurrentActiveSession: true,
    });

    expect(result.eventType).toBe(SecurityAlertEventType.SECOND_DEVICE);
    expect(result.riskScore).toBeGreaterThanOrEqual(85);
  });

  it('classifies failed attestation or mutated public key on same instance as INTEGRITY_FAILURE', () => {
    const result = classifier.evaluate({
      existingBinding: baseBinding,
      attempted: {
        appInstanceId: baseBinding.appInstanceId,
        publicKey: '-----BEGIN PUBLIC KEY-----\nTAMPERED\n-----END PUBLIC KEY-----',
        deviceIdHash: baseBinding.deviceIdHash,
        platform: DevicePlatform.ANDROID,
        deviceManufacturer: 'Samsung',
        deviceModel: 'SM-S928B',
        osVersion: '14',
        ipAddress: '197.55.10.1',
      },
      attestationStatus: AttestationStatus.FAILED,
      signatureValid: true,
      hasConcurrentActiveSession: false,
    });

    expect(result.eventType).toBe(SecurityAlertEventType.INTEGRITY_FAILURE);
    expect(result.classification).toBe('INTEGRITY_COMPROMISE');
    expect(result.riskScore).toBe(95);
  });
});
