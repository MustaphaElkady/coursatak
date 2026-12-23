import { VideoAssetStatus, VideoProvider } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { SignedWatermarkPayload } from '@coursatak/shared-types';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AppConfigService } from '../../config/app-config.service';
import { validateEnv } from '../../config/env.schema';
import { VdoCipherDrmAdapter } from './vdocipher-drm.adapter';

describe('VdoCipherDrmAdapter (Phase 4 Production DRM Adapter)', () => {
  const originalFetch = global.fetch;
  const fakeSecret = 'vdo_secret_unit_test_value_1234567890';

  const makeAdapter = (folderId = '') => {
    const mockConfig = {
      get: (key: string) => {
        if (key === 'VDOCIPHER_API_BASE_URL') return 'https://dev.vdocipher.com/api';
        if (key === 'VDOCIPHER_API_SECRET') return fakeSecret;
        if (key === 'VDOCIPHER_FOLDER_ID') return folderId;
        return '';
      },
    } as unknown as AppConfigService;
    return new VdoCipherDrmAdapter(mockConfig);
  };

  const sampleWatermark: SignedWatermarkPayload = {
    displayName: 'أحمد الكيميائي',
    maskedPhone: '+20 10X XXX 5678',
    studentCode: 'STU-000123',
    sessionTag: 'SES-12345678',
    issuedAt: '2026-12-19T12:00:00.000Z',
    expiresAt: '2026-12-19T12:15:00.000Z',
    signature: 'hmac_sig_example',
  };

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('requests S3 multipart upload credentials via PUT /videos without exposing API secret', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        videoId: 'vdo_vid_abc123',
        clientPayload: {
          uploadLink: 'https://vdocipher-incoming.s3.amazonaws.com',
          policy: 'base64-policy',
          key: 'incoming/vdo_vid_abc123/file.mp4',
          'x-amz-signature': 'sig-xyz',
          'x-amz-algorithm': 'AWS4-HMAC-SHA256',
          'x-amz-date': '20261219T120000Z',
          'x-amz-credential': 'AKIA.../aws4_request',
        },
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = makeAdapter('folder-chem-1');
    const result = await adapter.createUploadAuthorization({
      assetId: 'asset-1',
      title: 'الكيمياء العضوية - المحاضرة 1',
      instructorId: 'inst-1',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toContain('https://dev.vdocipher.com/api/videos?');
    expect(calledUrl).toContain('folderId=folder-chem-1');
    expect(calledInit.method).toBe('PUT');
    expect((calledInit.headers as Record<string, string>).Authorization).toBe(
      `Apisecret ${fakeSecret}`,
    );

    expect(result.provider).toBe(VideoProvider.VDOCIPHER);
    expect(result.providerAssetId).toBe('vdo_vid_abc123');
    expect(result.uploadMethod).toBe('POST');
    expect(result.uploadUrl).toBe('https://vdocipher-incoming.s3.amazonaws.com');
    expect(result.uploadFields?.policy).toBe('base64-policy');
    expect(JSON.stringify(result)).not.toContain(fakeSecret);
  });

  it('issues online OTP with moving rtext watermark annotations and returns mediaId/otp/playbackInfo', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        otp: 'otp_online_999',
        playbackInfo: 'eyJ2aWRlb0lkIjoidmRvX3ZpZF8xIn0=',
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = makeAdapter();
    const res = await adapter.issueOnlinePlaybackAuth({
      providerAssetId: 'vdo_vid_1',
      studentId: 'stu-1',
      sessionId: 'ses-1',
      ttlSeconds: 300,
      watermark: sampleWatermark,
    });

    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe('https://dev.vdocipher.com/api/videos/vdo_vid_1/otp');
    const parsedBody = JSON.parse(calledInit.body as string) as Record<string, unknown>;
    expect(parsedBody.ttl).toBe(300);
    expect(parsedBody.userId).toBe('stu-1');
    expect(typeof parsedBody.annotate).toBe('string');
    expect(parsedBody.annotate as string).toContain('STU-000123');
    expect(parsedBody.annotate as string).toContain('SES-12345678');

    expect(res.provider).toBe(VideoProvider.VDOCIPHER);
    expect(res.providerPayload.otp).toBe('otp_online_999');
    expect(res.providerPayload.mediaId).toBe('vdo_vid_1');
    expect(JSON.stringify(res)).not.toContain(fakeSecret);
  });

  it('issues persistent offline license OTP with serialized licenseRules (canPersist + rentalDuration)', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        otp: 'otp_offline_777',
        playbackInfo: 'eyJ2aWRlb0lkIjoidmRvX3ZpZF8yIn0=',
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = makeAdapter();
    const res = await adapter.issueOfflineLicenseAuth({
      providerAssetId: 'vdo_vid_2',
      studentId: 'stu-1',
      deviceBindingId: 'bind-1',
      licenseId: 'lic-1',
      rentalDurationSeconds: 604800, // 7 days
      watermark: sampleWatermark,
    });

    const [, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    const parsedBody = JSON.parse(calledInit.body as string) as Record<string, unknown>;
    expect(parsedBody.ttl).toBe(300);
    expect(JSON.parse(parsedBody.licenseRules as string)).toEqual({
      canPersist: true,
      rentalDuration: 604800,
    });

    expect(res.provider).toBe(VideoProvider.VDOCIPHER);
    expect(res.providerLicenseId).toBe('vdo_lic_lic-1');
    expect(res.providerPayload.persistent).toBe(true);
    expect(res.providerPayload.rentalDurationSeconds).toBe(604800);
  });

  it('maps remote VdoCipher statuses accurately and reports honest offline revocation behavior', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'vdo_vid_3',
        status: 'ready',
        length: 2415.4,
      }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const adapter = makeAdapter();
    const status = await adapter.getAssetStatus('vdo_vid_3');
    expect(status.status).toBe(VideoAssetStatus.READY);
    expect(status.durationSeconds).toBe(2415);

    const revokeResult = await adapter.revokeLicense('vdo_lic_1');
    expect(revokeResult).toEqual({ revokedRemotely: false });
  });

  it('converts upstream VdoCipher failures into DRM_PROVIDER_UNAVAILABLE without leaking API secret', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      text: async () => 'upstream overloaded',
    }) as unknown as typeof fetch;

    const adapter = makeAdapter();
    try {
      await adapter.getAssetStatus('vdo_vid_err');
      fail('Expected DomainException');
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(DomainException);
      const domainErr = err as DomainException;
      expect(domainErr.code).toBe(ApiErrorCode.DRM_PROVIDER_UNAVAILABLE);
      expect(JSON.stringify(domainErr)).not.toContain(fakeSecret);
    }
  });

  it('rejects DRM_PROVIDER=VDOCIPHER in env validation when VDOCIPHER_API_SECRET is missing', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
        JWT_ACCESS_SECRET: 'a'.repeat(32),
        DEVICE_SIGNAL_PEPPER: 'b'.repeat(32),
        WATERMARK_SIGNING_SECRET: 'c'.repeat(32),
        DRM_PROVIDER: 'VDOCIPHER',
        VDOCIPHER_API_SECRET: '',
      }),
    ).toThrow(/VDOCIPHER_API_SECRET/);
  });
});
