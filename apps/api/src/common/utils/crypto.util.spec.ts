import { generateKeyPairSync, sign } from 'node:crypto';
import { computeDeviceSignalHash, verifyAsymmetricSignature } from './crypto.util';
import { generateUuidV7 } from './uuid.util';

describe('Crypto & UUIDv7 utilities', () => {
  it('generates RFC 9562 UUIDv7 strings with version 7 and RFC variant bits', () => {
    const id = generateUuidV7();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('verifies Ed25519 installation signatures and rejects tampered payloads', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const payload = 'challenge-1:nonce-abc:inst-1:+201011112222';
    const sig = sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64');

    expect(verifyAsymmetricSignature(pubPem, payload, sig)).toBe(true);
    expect(verifyAsymmetricSignature(pubPem, `${payload}-tampered`, sig)).toBe(false);
    expect(verifyAsymmetricSignature('invalid-pem', payload, sig)).toBe(false);
  });

  it('verifies ECDSA P-256 installation signatures', () => {
    const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
    const pubPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
    const payload = 'challenge-2:nonce-xyz:inst-2:+201022223333';
    const sig = sign('sha256', Buffer.from(payload, 'utf8'), privateKey).toString('base64');

    expect(verifyAsymmetricSignature(pubPem, payload, sig)).toBe(true);
    expect(verifyAsymmetricSignature(pubPem, 'wrong-payload', sig)).toBe(false);
  });

  it('computes consistent server-peppered device signal hashes', () => {
    const h1 = computeDeviceSignalHash('pepper-secret', {
      platform: 'ANDROID',
      deviceManufacturer: 'Samsung',
      deviceModel: 'SM-S928B',
      vendorSignal: 'sig-1',
    });
    const h2 = computeDeviceSignalHash('pepper-secret', {
      platform: 'android',
      deviceManufacturer: ' samsung ',
      deviceModel: 'sm-s928b',
      vendorSignal: 'sig-1',
    });
    const h3 = computeDeviceSignalHash('pepper-secret', {
      platform: 'ANDROID',
      deviceManufacturer: 'Samsung',
      deviceModel: 'SM-S928B',
      vendorSignal: 'sig-2',
    });

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});
