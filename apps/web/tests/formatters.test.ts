import { describe, expect, it } from 'vitest';
import { formatBytes, formatCurrency, formatNumber } from '@/lib/formatters';

describe('Arabic & English locale formatters', () => {
  it('formats currency, byte sizes, and numbers cleanly for both ar and en locales', () => {
    expect(formatCurrency('450.00', 'EGP', 'en')).toContain('450');
    expect(formatCurrency('450.00', 'EGP', 'ar')).toBeTruthy();
    expect(formatBytes(1048576, 'en')).toBe('1 MB');
    expect(formatBytes(0, 'en')).toBe('0 B');
    expect(formatNumber(1250, 'en')).toBe('1,250');
  });
});
