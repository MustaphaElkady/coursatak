export const E164_PHONE_REGEX = /^\+[1-9]\d{7,14}$/;
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_PAGE_LIMIT = 100;
export const DEFAULT_PAGE_LIMIT = 20;

export function normalizePhone(raw: string): string {
  const cleaned = raw.trim().replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('00')) {
    return `+${cleaned.slice(2)}`;
  }
  return cleaned;
}

export function maskPhoneNumber(phone: string): string {
  const normalized = normalizePhone(phone);
  if (normalized.length <= 6) {
    return '***';
  }
  const prefix = normalized.slice(0, 3);
  const suffix = normalized.slice(-4);
  return `${prefix} *** *** ${suffix}`;
}
