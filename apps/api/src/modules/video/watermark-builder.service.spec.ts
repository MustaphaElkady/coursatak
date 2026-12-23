import { AppConfigService } from '../../config/app-config.service';
import { WatermarkBuilderService } from './watermark-builder.service';

describe('WatermarkBuilderService', () => {
  const mockConfig = {
    get: (key: string) => {
      if (key === 'WATERMARK_SIGNING_SECRET') {
        return 'unit_test_watermark_signing_secret_at_least_32_chars';
      }
      throw new Error(`Unexpected key: ${key}`);
    },
  } as unknown as AppConfigService;

  const service = new WatermarkBuilderService(mockConfig);

  it('masks phone number by default and signs watermark payload with HMAC-SHA256', () => {
    const expiresAt = new Date('2027-01-01T00:00:00.000Z');
    const watermark = service.buildSignedWatermark({
      displayName: 'أحمد محمود',
      phone: '+201012345678',
      studentCode: 'STU-000123',
      sessionTag: 'SES-ABCDEF12',
      expiresAt,
      maskPhone: true,
    });

    expect(watermark.maskedPhone).toBe('+20 *** *** 5678');
    expect(watermark.maskedPhone).not.toContain('101234');
    expect(watermark.studentCode).toBe('STU-000123');
    expect(watermark.signature).toMatch(/^[a-f0-9]{64}$/);
  });

  it('preserves full phone only when maskPhone is explicitly disabled', () => {
    const watermark = service.buildSignedWatermark({
      displayName: 'أحمد محمود',
      phone: '+201012345678',
      studentCode: 'STU-000123',
      sessionTag: 'SES-ABCDEF12',
      expiresAt: new Date('2027-01-01T00:00:00.000Z'),
      maskPhone: false,
    });

    expect(watermark.maskedPhone).toBe('+201012345678');
  });
});
