'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { FlaskConical, Globe, Lock, ShieldCheck } from 'lucide-react';
import { ApiClientError, authLogin } from '@/lib/api-client';
import { useLocale } from '@/localization/locale-context';
import { Button, Card, CardContent, Input, Label } from '@/components/ui/primitives';

const loginSchema = z.object({
  identifier: z.string().trim().min(4, 'أدخل رقم الهاتف أو البريد الإلكتروني'),
  password: z.string().min(6, 'كلمة المرور مطلوبة'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { locale, dir, t, toggleLocale } = useLocale();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const user = await authLogin(values.identifier, values.password);
      if (user.roles.includes('SUPER_ADMIN' as never) || user.roles.includes('ADMIN' as never)) {
        router.replace('/admin');
      } else if (
        user.roles.includes('INSTRUCTOR' as never) ||
        user.roles.includes('ASSISTANT' as never)
      ) {
        router.replace('/instructor');
      } else {
        setServerError(t.auth.studentNotAllowed);
      }
    } catch (err: unknown) {
      if (err instanceof ApiClientError) {
        setServerError(err.localized(locale));
      } else {
        setServerError(t.common.errorTitle);
      }
    }
  };

  return (
    <div
      dir={dir}
      className="min-h-screen bg-gradient-to-bl from-brand-950 via-slate-950 to-slate-900 flex flex-col justify-between p-6"
    >
      <div className="flex items-center justify-between max-w-6xl w-full mx-auto">
        <div className="flex items-center gap-3 text-white">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500 shadow-lg">
            <FlaskConical className="h-5 w-5" />
          </div>
          <div>
            <p className="text-lg font-bold">{t.brand.name}</p>
            <p className="text-xs text-slate-400">{t.brand.tagline}</p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={toggleLocale}
          className="border-slate-700 bg-slate-900/60 text-slate-200 hover:bg-slate-800 hover:text-white"
        >
          <Globe className="h-4 w-4" />
          {t.common.switchLanguage}
        </Button>
      </div>

      <div className="mx-auto w-full max-w-md py-10">
        <Card className="border-slate-800/40 bg-white shadow-2xl">
          <CardContent className="p-7 sm:p-8">
            <div className="mb-6 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
                <Lock className="h-6 w-6" />
              </div>
              <h1 className="text-xl font-bold text-slate-900">{t.auth.title}</h1>
              <p className="mt-1.5 text-sm text-slate-500">{t.auth.subtitle}</p>
            </div>

            {serverError && (
              <div
                role="alert"
                className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <div>
                <Label htmlFor="identifier">{t.auth.identifierLabel}</Label>
                <Input
                  id="identifier"
                  type="text"
                  autoComplete="username"
                  dir="ltr"
                  className="text-start"
                  placeholder={t.auth.identifierPlaceholder}
                  {...register('identifier')}
                />
                {errors.identifier && (
                  <p className="mt-1 text-xs text-rose-600">{errors.identifier.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="password">{t.auth.passwordLabel}</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder={t.auth.passwordPlaceholder}
                  {...register('password')}
                />
                {errors.password && (
                  <p className="mt-1 text-xs text-rose-600">{errors.password.message}</p>
                )}
              </div>

              <Button type="submit" size="lg" loading={isSubmitting} className="w-full mt-2">
                {isSubmitting ? t.auth.submitting : t.auth.submit}
              </Button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-600">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
              <p>{t.auth.securityNote}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <footer className="text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {t.brand.name} — {t.brand.tagline}
      </footer>
    </div>
  );
}
