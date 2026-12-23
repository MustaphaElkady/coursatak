import { createHash, createHmac, randomBytes, timingSafeEqual, verify } from 'node:crypto';

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function hmacSha256Hex(secret: string, input: string): string {
  return createHmac('sha256', secret).update(input, 'utf8').digest('hex');
}

export function generateOpaqueToken(bytes = 48): string {
  return randomBytes(bytes).toString('base64url');
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verifies an Ed25519 or ECDSA P-256 signature using a PEM-encoded SPKI public key.
 * Returns false on malformed keys or invalid signatures instead of throwing.
 */
export function verifyAsymmetricSignature(
  publicKeyPem: string,
  payload: string,
  signatureBase64: string,
): boolean {
  try {
    const signature = Buffer.from(signatureBase64, 'base64');
    const data = Buffer.from(payload, 'utf8');
    // Ed25519 uses null algorithm; ECDSA P-256 uses sha256.
    if (publicKeyPem.includes('BEGIN PUBLIC KEY')) {
      try {
        if (verify(null, data, publicKeyPem, signature)) {
          return true;
        }
      } catch {
        // Fallback to sha256 for ECDSA P-256 / RSA keys
      }
      return verify('sha256', data, publicKeyPem, signature);
    }
    return false;
  } catch {
    return false;
  }
}

export function computeDeviceSignalHash(
  pepper: string,
  signals: {
    platform: string;
    deviceManufacturer?: string | null;
    deviceModel: string;
    vendorSignal?: string | null;
  },
): string {
  const normalized = [
    signals.platform.trim().toUpperCase(),
    (signals.deviceManufacturer ?? '').trim().toLowerCase(),
    signals.deviceModel.trim().toLowerCase(),
    (signals.vendorSignal ?? '').trim(),
  ].join('|');
  return hmacSha256Hex(pepper, normalized);
}
