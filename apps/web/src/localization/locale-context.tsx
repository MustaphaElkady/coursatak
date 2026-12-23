'use client';

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { arDictionary } from './ar';
import { enDictionary } from './en';

export type Locale = 'ar' | 'en';

interface LocaleContextValue {
  locale: Locale;
  dir: 'rtl' | 'ltr';
  setLocale: (locale: Locale) => void;
  toggleLocale: () => void;
  t: typeof arDictionary;
  statusLabel: (status: string) => string;
  roleLabel: (role: string) => string;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function LocaleProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('ar');

  useEffect(() => {
    const saved = typeof window !== 'undefined' ? window.localStorage.getItem('coursatak_locale') : null;
    if (saved === 'en' || saved === 'ar') {
      setLocaleState(saved);
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
      document.documentElement.dir = locale === 'ar' ? 'rtl' : 'ltr';
    }
  }, [locale]);

  const setLocale = (next: Locale) => {
    setLocaleState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('coursatak_locale', next);
    }
  };

  const value = useMemo<LocaleContextValue>(() => {
    const dict = (locale === 'ar' ? arDictionary : enDictionary) as unknown as typeof arDictionary;
    return {
      locale,
      dir: locale === 'ar' ? 'rtl' : 'ltr',
      setLocale,
      toggleLocale: () => setLocale(locale === 'ar' ? 'en' : 'ar'),
      t: dict,
      statusLabel: (status: string) =>
        (dict.statuses as Record<string, string>)[status] ?? status,
      roleLabel: (role: string) => (dict.roles as Record<string, string>)[role] ?? role,
    };
  }, [locale]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error('useLocale must be used inside LocaleProvider');
  }
  return ctx;
}
