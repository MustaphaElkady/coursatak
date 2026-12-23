import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '@/localization/locale-context';
import { ToastProvider } from '@/components/ui/primitives';
import { SecurityCenter } from '@/features/security_alerts/security-center';

function wrap(ui: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={qc}>
      <LocaleProvider>
        <ToastProvider>{ui}</ToastProvider>
      </LocaleProvider>
    </QueryClientProvider>
  );
}

describe('SecurityCenter real-time alert review & audited actions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it('displays device comparison, reinstall warning, and requires audit reason before permanently banning', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);

      if (url.includes('/api/auth/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: 'admin-1', fullName: 'مدير النظام', roles: ['SUPER_ADMIN'] },
          }),
          { status: 200 },
        );
      }

      if (url.includes('/api/proxy/settings/security-policy')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'pol-1',
              name: 'default',
              deviceSecurityMode: 'HOLD_FOR_ADMIN_APPROVAL',
              strictAutoBan: false,
              deviceLimit: 1,
              defaultOfflineLicenseDays: 7,
              onlineAuthTtlSeconds: 300,
              requirePlatformAttestation: true,
              blockPlaybackOnOpenAlert: true,
              maskWatermarkPhone: true,
              updatedAt: '2026-12-19T00:00:00.000Z',
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes('/api/proxy/security-alerts/alert-1/actions/permanently-ban')) {
        expect(init?.method).toBe('POST');
        const parsed = JSON.parse(String(init?.body));
        expect(parsed.reason).toBe('تأكيد مشاركة الحساب مع طالب آخر');
        return new Response(
          JSON.stringify({
            success: true,
            data: { id: 'alert-1', status: 'BANNED' },
          }),
          { status: 201 },
        );
      }

      if (url.includes('/api/proxy/security-alerts/alert-1')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: {
              id: 'alert-1',
              studentId: 'stu-1',
              attemptedAppInstanceId: 'inst-new-2',
              attemptedDeviceFingerprint: 'hash-2',
              platform: 'ANDROID',
              deviceManufacturer: 'Samsung',
              deviceModel: 'SM-S928B',
              osVersion: '14',
              ipAddress: '197.55.10.9',
              countryCode: 'EG',
              attestationStatus: 'VERIFIED_STRONG',
              eventType: 'REINSTALL',
              riskScore: 42,
              riskSignals: { sameModel: true, classification: 'POSSIBLE_REINSTALL' },
              status: 'OPEN',
              resolutionNote: null,
              createdAt: '2026-12-19T10:00:00.000Z',
              resolvedAt: null,
              student: {
                id: 'stu-1',
                fullName: 'أحمد طارق',
                phone: '+201012345678',
                status: 'ACTIVE',
                studentProfile: { studentCode: 'STU-000123' },
              },
              existingBinding: {
                id: 'bind-1',
                platform: 'ANDROID',
                deviceManufacturer: 'Samsung',
                deviceModel: 'SM-S928B',
                osVersion: '14',
                appInstanceId: 'inst-orig-1',
                attestationStatus: 'VERIFIED_STRONG',
                status: 'ACTIVE',
                firstBoundAt: '2026-12-01T10:00:00.000Z',
                lastSeenAt: '2026-12-18T10:00:00.000Z',
              },
              previousIncidentsCount: 0,
              previousIncidents: [],
            },
          }),
          { status: 200 },
        );
      }

      if (url.includes('/api/proxy/security-alerts')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: [
              {
                id: 'alert-1',
                studentId: 'stu-1',
                attemptedDeviceFingerprint: 'hash-2',
                platform: 'ANDROID',
                deviceModel: 'SM-S928B',
                ipAddress: '197.55.10.9',
                attestationStatus: 'VERIFIED_STRONG',
                eventType: 'REINSTALL',
                riskScore: 42,
                riskSignals: {},
                status: 'OPEN',
                createdAt: '2026-12-19T10:00:00.000Z',
                student: {
                  id: 'stu-1',
                  fullName: 'أحمد طارق',
                  phone: '+201012345678',
                  status: 'ACTIVE',
                  studentProfile: { studentCode: 'STU-000123' },
                },
                existingBinding: null,
              },
            ],
            meta: { openCount: 1, requestId: 'req-1', timestamp: '2026-12-19T10:00:00.000Z' },
          }),
          { status: 200 },
        );
      }

      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });

    vi.stubGlobal('fetch', fetchMock);

    render(wrap(<SecurityCenter />));

    // Wait for alert details and all three admin actions to render
    expect(await screen.findByText('موافقة وإعادة تعيين الجهاز')).toBeInTheDocument();
    expect(screen.getByText('الإبقاء على الحظر')).toBeInTheDocument();
    expect(screen.getByText('حظر نهائي للحساب')).toBeInTheDocument();
    expect(screen.getByText(/مؤشرات إعادة تثبيت محتملة/)).toBeInTheDocument();

    // Open Permanent Ban confirmation modal and submit mandatory reason
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'حظر نهائي للحساب' }));

    const reasonInput = await screen.findByLabelText(/السبب الإداري/);
    await user.type(reasonInput, 'تأكيد مشاركة الحساب مع طالب آخر');

    const confirmButtons = screen.getAllByRole('button', { name: 'حظر نهائي للحساب' });
    await user.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/proxy/security-alerts/alert-1/actions/permanently-ban',
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });
});
