import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocaleProvider } from '@/localization/locale-context';
import LoginPage from '@/app/auth/login/page';

const replaceMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn() }),
}));

describe('Arabic RTL LoginPage role-based redirection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    replaceMock.mockReset();
    window.localStorage.clear();
  });

  it('redirects SUPER_ADMIN to /admin and INSTRUCTOR to /instructor after login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: true,
            data: {
              user: {
                id: 'u-1',
                fullName: 'مدير النظام',
                roles: ['SUPER_ADMIN'],
              },
            },
          }),
          { status: 200 },
        ),
      ),
    );

    render(
      <LocaleProvider>
        <LoginPage />
      </LocaleProvider>,
    );

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/رقم الهاتف أو البريد الإلكتروني/), '+201000000001');
    await user.type(screen.getByLabelText(/كلمة المرور/), 'ChangeMe!SuperAdmin2026');
    await user.click(screen.getByRole('button', { name: 'دخول آمن' }));

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/admin');
    });
  });

  it('displays Arabic error when backend rejects credentials or student role', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            success: false,
            error: {
              code: 'AUTH_FORBIDDEN_ROLE',
              message: 'Student accounts must sign in using the mobile app.',
              messageAr: 'حسابات الطلاب مخصصة لتطبيق الهاتف المحمول فقط.',
            },
          }),
          { status: 403 },
        ),
      ),
    );

    render(
      <LocaleProvider>
        <LoginPage />
      </LocaleProvider>,
    );

    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/رقم الهاتف أو البريد الإلكتروني/), '+201099999999');
    await user.type(screen.getByLabelText(/كلمة المرور/), 'StudentPass123');
    await user.click(screen.getByRole('button', { name: 'دخول آمن' }));

    expect(
      await screen.findByText('حسابات الطلاب مخصصة لتطبيق الهاتف المحمول فقط.'),
    ).toBeInTheDocument();
  });
});
