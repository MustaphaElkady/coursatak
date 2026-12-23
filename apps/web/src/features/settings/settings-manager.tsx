'use client';

import React, { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { ShieldCheck } from 'lucide-react';
import { apiGet, apiPatch, ApiClientError, authFetchMe } from '@/lib/api-client';
import type { SecurityPolicyData } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ErrorState,
  Input,
  Label,
  LoadingState,
  Select,
  Switch,
  useToast,
} from '@/components/ui/primitives';

const securityPolicySchema = z.object({
  deviceSecurityMode: z.enum(['HOLD_FOR_ADMIN_APPROVAL', 'STRICT_AUTO_BAN']),
  defaultOfflineLicenseDays: z.coerce.number().int().min(1).max(30),
  onlineAuthTtlSeconds: z.coerce.number().int().min(60).max(3600),
  requirePlatformAttestation: z.boolean(),
  blockPlaybackOnOpenAlert: z.boolean(),
  maskWatermarkPhone: z.boolean(),
});

type PolicyFormValues = z.infer<typeof securityPolicySchema>;

interface PlatformSettingRow {
  id: string;
  key: string;
  value: Record<string, unknown>;
  description: string | null;
}

export function SettingsManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const meQuery = useQuery({ queryKey: ['auth-me'], queryFn: authFetchMe });
  const isSuperAdmin = meQuery.data?.roles.includes('SUPER_ADMIN' as never) ?? false;

  const policyQuery = useQuery<SecurityPolicyData>({
    queryKey: ['security-policy'],
    queryFn: () => apiGet<SecurityPolicyData>('settings/security-policy'),
  });

  const platformQuery = useQuery<PlatformSettingRow[]>({
    queryKey: ['platform-settings'],
    queryFn: () => apiGet<PlatformSettingRow[]>('settings/platform'),
  });

  const form = useForm<PolicyFormValues>({
    resolver: zodResolver(securityPolicySchema),
    defaultValues: {
      deviceSecurityMode: 'HOLD_FOR_ADMIN_APPROVAL',
      defaultOfflineLicenseDays: 7,
      onlineAuthTtlSeconds: 300,
      requirePlatformAttestation: true,
      blockPlaybackOnOpenAlert: true,
      maskWatermarkPhone: true,
    },
  });

  useEffect(() => {
    if (policyQuery.data) {
      form.reset({
        deviceSecurityMode: policyQuery.data.deviceSecurityMode,
        defaultOfflineLicenseDays: policyQuery.data.defaultOfflineLicenseDays,
        onlineAuthTtlSeconds: policyQuery.data.onlineAuthTtlSeconds,
        requirePlatformAttestation: policyQuery.data.requirePlatformAttestation,
        blockPlaybackOnOpenAlert: policyQuery.data.blockPlaybackOnOpenAlert,
        maskWatermarkPhone: policyQuery.data.maskWatermarkPhone,
      });
    }
  }, [policyQuery.data, form]);

  const updatePolicyMutation = useMutation({
    mutationFn: (values: PolicyFormValues) =>
      apiPatch<SecurityPolicyData>('settings/security-policy', values),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم حفظ السياسة الأمنية وتوثيقها' : 'Security policy saved',
      });
      void queryClient.invalidateQueries({ queryKey: ['security-policy'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  if (policyQuery.isLoading) return <LoadingState />;
  if (policyQuery.isError) return <ErrorState onRetry={() => void policyQuery.refetch()} />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.settings.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.settings.subtitle}</p>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-brand-600" />
              {t.security.policyTitle}
            </CardTitle>
            <CardDescription>
              {!isSuperAdmin
                ? locale === 'ar'
                  ? 'عرض فقط — تعديل السياسات الأمنية محصور بمدير عام النظام (SUPER_ADMIN).'
                  : 'Read-only — SUPER_ADMIN role is required to modify security policies.'
                : t.settings.subtitle}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={form.handleSubmit((vals) => updatePolicyMutation.mutate(vals))}
            className="space-y-5 max-w-2xl"
          >
            <div>
              <Label htmlFor="deviceSecurityMode">{t.security.policyTitle}</Label>
              <Select
                id="deviceSecurityMode"
                disabled={!isSuperAdmin}
                {...form.register('deviceSecurityMode')}
              >
                <option value="HOLD_FOR_ADMIN_APPROVAL">
                  {t.statuses.HOLD_FOR_ADMIN_APPROVAL}
                </option>
                <option value="STRICT_AUTO_BAN">{t.statuses.STRICT_AUTO_BAN}</option>
              </Select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="defaultOfflineLicenseDays">{t.settings.offlineDaysLabel}</Label>
                <Input
                  id="defaultOfflineLicenseDays"
                  type="number"
                  min={1}
                  max={30}
                  disabled={!isSuperAdmin}
                  {...form.register('defaultOfflineLicenseDays')}
                />
              </div>
              <div>
                <Label htmlFor="onlineAuthTtlSeconds">{t.settings.onlineTtlLabel}</Label>
                <Input
                  id="onlineAuthTtlSeconds"
                  type="number"
                  min={60}
                  max={3600}
                  disabled={!isSuperAdmin}
                  {...form.register('onlineAuthTtlSeconds')}
                />
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="requirePlatformAttestation" className="mb-0">
                  {t.settings.requireAttestation}
                </Label>
                <Switch
                  id="requirePlatformAttestation"
                  disabled={!isSuperAdmin}
                  checked={form.watch('requirePlatformAttestation')}
                  onCheckedChange={(v) => form.setValue('requirePlatformAttestation', v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-slate-200/70 pt-3">
                <Label htmlFor="blockPlaybackOnOpenAlert" className="mb-0">
                  {t.settings.blockOnOpenAlert}
                </Label>
                <Switch
                  id="blockPlaybackOnOpenAlert"
                  disabled={!isSuperAdmin}
                  checked={form.watch('blockPlaybackOnOpenAlert')}
                  onCheckedChange={(v) => form.setValue('blockPlaybackOnOpenAlert', v)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-slate-200/70 pt-3">
                <Label htmlFor="maskWatermarkPhone" className="mb-0">
                  {t.settings.maskWatermarkPhone}
                </Label>
                <Switch
                  id="maskWatermarkPhone"
                  disabled={!isSuperAdmin}
                  checked={form.watch('maskWatermarkPhone')}
                  onCheckedChange={(v) => form.setValue('maskWatermarkPhone', v)}
                />
              </div>
            </div>

            {isSuperAdmin && (
              <Button type="submit" loading={updatePolicyMutation.isPending}>
                {updatePolicyMutation.isPending ? t.common.saving : t.common.save}
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      {/* Platform Key-Value Settings Overview */}
      <Card>
        <CardHeader>
          <CardTitle>{t.settings.platformIdentity}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(platformQuery.data ?? []).map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 bg-slate-50/50 p-4 flex flex-col gap-1"
            >
              <p className="font-mono text-xs font-bold text-brand-700">{item.key}</p>
              {item.description && <p className="text-xs text-slate-500">{item.description}</p>}
              <pre dir="ltr" className="mt-1 overflow-x-auto text-xs text-slate-800">
                {JSON.stringify(item.value, null, 2)}
              </pre>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
