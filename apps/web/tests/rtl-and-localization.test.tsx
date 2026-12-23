import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { LocaleProvider, useLocale } from '@/localization/locale-context';
import { StatusBadge } from '@/components/ui/primitives';

function Probe() {
  const { locale, dir, t, toggleLocale } = useLocale();
  return (
    <div data-testid="probe" data-locale={locale} data-dir={dir}>
      <h1>{t.brand.name}</h1>
      <StatusBadge status="PENDING" />
      <StatusBadge status="REINSTALL" />
      <StatusBadge status="HOLD_FOR_ADMIN_APPROVAL" />
      <button type="button" onClick={toggleLocale}>
        {t.common.switchLanguage}
      </button>
    </div>
  );
}

describe('Arabic-first RTL localization system', () => {
  it('defaults to Arabic (ar) with dir="rtl" and switches cleanly to English (ltr)', async () => {
    window.localStorage.clear();
    render(
      <LocaleProvider>
        <Probe />
      </LocaleProvider>,
    );

    const probe = screen.getByTestId('probe');
    expect(probe).toHaveAttribute('data-locale', 'ar');
    expect(probe).toHaveAttribute('data-dir', 'rtl');
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');

    expect(screen.getByText('كورساتك')).toBeInTheDocument();
    expect(screen.getByText('بانتظار الموافقة')).toBeInTheDocument();
    expect(screen.getByText('احتمال إعادة تثبيت')).toBeInTheDocument();
    expect(screen.getByText('إيقاف مؤقت بانتظار قرار الإدارة')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'English' }));

    expect(probe).toHaveAttribute('data-locale', 'en');
    expect(probe).toHaveAttribute('data-dir', 'ltr');
    expect(document.documentElement.dir).toBe('ltr');
    expect(screen.getByText('Coursatak')).toBeInTheDocument();
    expect(screen.getByText('Pending Approval')).toBeInTheDocument();
  });
});
