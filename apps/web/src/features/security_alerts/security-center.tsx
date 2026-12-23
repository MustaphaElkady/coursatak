'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Globe,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
} from 'lucide-react';
import { apiGet, apiGetPaginated, apiPatch, apiPost, ApiClientError, authFetchMe } from '@/lib/api-client';
import { formatDateTime } from '@/lib/formatters';
import type { SecurityAlertItem, SecurityPolicyData } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmReasonDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Select,
  StatusBadge,
  useToast,
} from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';

type ResolutionActionType = 'approve-reset' | 'keep-blocked' | 'permanently-ban';

export function SecurityCenter() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState<string>('OPEN');
  const [eventFilter, setEventFilter] = useState<string>('');
  const [selectedAlertId, setSelectedAlertId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    alert: SecurityAlertItem;
    type: ResolutionActionType;
  } | null>(null);

  const meQuery = useQuery({ queryKey: ['auth-me'], queryFn: authFetchMe });
  const isSuperAdmin = meQuery.data?.roles.includes('SUPER_ADMIN' as never) ?? false;

  const policyQuery = useQuery<SecurityPolicyData>({
    queryKey: ['security-policy'],
    queryFn: () => apiGet<SecurityPolicyData>('settings/security-policy'),
  });

  const alertsQuery = useQuery({
    queryKey: ['security-alerts', { statusFilter, eventFilter }],
    queryFn: () =>
      apiGetPaginated<SecurityAlertItem>('security-alerts', {
        status: statusFilter || undefined,
        eventType: eventFilter || undefined,
        limit: 40,
      }),
  });

  const activeId = selectedAlertId ?? alertsQuery.data?.data[0]?.id ?? null;

  const detailQuery = useQuery<SecurityAlertItem>({
    queryKey: ['security-alert-detail', activeId],
    queryFn: () => apiGet<SecurityAlertItem>(`security-alerts/${activeId}`),
    enabled: Boolean(activeId),
  });

  const resolveMutation = useMutation({
    mutationFn: ({
      alertId,
      type,
      reason,
    }: {
      alertId: string;
      type: ResolutionActionType;
      reason: string;
    }) => apiPost(`security-alerts/${alertId}/actions/${type}`, { reason }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title:
          locale === 'ar'
            ? 'تم تنفيذ القرار الأمني وتوثيقه في سجل التدقيق'
            : 'Security decision executed and audited',
      });
      setPendingAction(null);
      void queryClient.invalidateQueries({ queryKey: ['security-alerts'] });
      void queryClient.invalidateQueries({ queryKey: ['security-alert-detail'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const policyMutation = useMutation({
    mutationFn: (mode: 'HOLD_FOR_ADMIN_APPROVAL' | 'STRICT_AUTO_BAN') =>
      apiPatch<SecurityPolicyData>('settings/security-policy', { deviceSecurityMode: mode }),
    onSuccess: (updated) => {
      pushToast({
        tone: 'success',
        title:
          locale === 'ar'
            ? `تم تحديث سياسة أمان الأجهزة إلى: ${t.statuses[updated.deviceSecurityMode]}`
            : `Device security policy set to ${updated.deviceSecurityMode}`,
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

  const alerts = alertsQuery.data?.data ?? [];
  const openCount = alertsQuery.data?.meta?.openCount ?? 0;
  const detail = detailQuery.data;

  const actionMeta: Record<
    ResolutionActionType,
    { title: string; desc: string; label: string; variant: 'warning' | 'primary' | 'danger' }
  > = {
    'approve-reset': {
      title: t.security.actionApproveReset,
      desc: t.security.confirmApproveResetDesc,
      label: t.security.actionApproveReset,
      variant: 'warning',
    },
    'keep-blocked': {
      title: t.security.actionKeepBlocked,
      desc: t.security.confirmKeepBlockedDesc,
      label: t.security.actionKeepBlocked,
      variant: 'primary',
    },
    'permanently-ban': {
      title: t.security.actionPermanentlyBan,
      desc: t.security.confirmPermanentBanDesc,
      label: t.security.actionPermanentlyBan,
      variant: 'danger',
    },
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{t.security.title}</h1>
            <Badge tone={openCount > 0 ? 'rose' : 'emerald'} className="tabular-nums">
              {openCount} {locale === 'ar' ? 'تنبيه مفتوح' : 'open'}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-500">{t.security.subtitle}</p>
        </div>
      </div>

      {/* Global Device Security Mode Policy Banner */}
      {policyQuery.data && (
        <Card className="border-slate-200">
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-brand-600" />
                {t.security.policyTitle}
              </CardTitle>
              <CardDescription>
                {policyQuery.data.deviceSecurityMode === 'HOLD_FOR_ADMIN_APPROVAL'
                  ? t.security.policyHoldDesc
                  : t.security.policyStrictDesc}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant={
                  policyQuery.data.deviceSecurityMode === 'HOLD_FOR_ADMIN_APPROVAL'
                    ? 'primary'
                    : 'outline'
                }
                disabled={!isSuperAdmin || policyMutation.isPending}
                onClick={() => policyMutation.mutate('HOLD_FOR_ADMIN_APPROVAL')}
              >
                {t.statuses.HOLD_FOR_ADMIN_APPROVAL}
              </Button>
              <Button
                size="sm"
                variant={
                  policyQuery.data.deviceSecurityMode === 'STRICT_AUTO_BAN' ? 'danger' : 'outline'
                }
                disabled={!isSuperAdmin || policyMutation.isPending}
                onClick={() => policyMutation.mutate('STRICT_AUTO_BAN')}
              >
                {t.statuses.STRICT_AUTO_BAN}
              </Button>
            </div>
          </CardHeader>
        </Card>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="w-48">
          <Select
            aria-label={t.common.status}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setSelectedAlertId(null);
            }}
          >
            <option value="">{t.common.all}</option>
            <option value="OPEN">{t.statuses.OPEN}</option>
            <option value="APPROVED">{t.statuses.APPROVED}</option>
            <option value="BLOCKED">{t.statuses.BLOCKED}</option>
            <option value="BANNED">{t.statuses.BANNED}</option>
          </Select>
        </div>
        <div className="w-56">
          <Select
            aria-label={t.security.eventClassification}
            value={eventFilter}
            onChange={(e) => {
              setEventFilter(e.target.value);
              setSelectedAlertId(null);
            }}
          >
            <option value="">{t.common.all}</option>
            <option value="SECOND_DEVICE">{t.statuses.SECOND_DEVICE}</option>
            <option value="REINSTALL">{t.statuses.REINSTALL}</option>
            <option value="INTEGRITY_FAILURE">{t.statuses.INTEGRITY_FAILURE}</option>
            <option value="TOKEN_REUSE">{t.statuses.TOKEN_REUSE}</option>
          </Select>
        </div>
      </div>

      {/* Main Master-Detail Security Layout */}
      {alertsQuery.isLoading ? (
        <LoadingState />
      ) : alertsQuery.isError ? (
        <ErrorState onRetry={() => void alertsQuery.refetch()} />
      ) : alerts.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Alert List */}
          <div className="space-y-2.5 lg:col-span-5">
            {alerts.map((al) => {
              const selected = al.id === activeId;
              return (
                <button
                  key={al.id}
                  type="button"
                  onClick={() => setSelectedAlertId(al.id)}
                  className={cn(
                    'w-full rounded-2xl border p-4 text-start transition-all',
                    selected
                      ? 'border-brand-500 bg-brand-50/40 ring-2 ring-brand-500/20 shadow-sm'
                      : 'border-slate-200 bg-white hover:border-slate-300',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{al.student.fullName}</p>
                      <p className="text-xs text-slate-500 tabular-nums" dir="ltr">
                        {al.student.phone}{' '}
                        {al.student.studentProfile ? `• ${al.student.studentProfile.studentCode}` : ''}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'rounded-lg px-2 py-1 text-xs font-extrabold tabular-nums',
                        al.riskScore >= 75
                          ? 'bg-rose-100 text-rose-700'
                          : al.riskScore >= 50
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-sky-100 text-sky-700',
                      )}
                    >
                      {al.riskScore}/100
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <StatusBadge status={al.eventType} />
                    <StatusBadge status={al.status} />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {al.deviceModel ?? '—'} ({al.platform ?? '—'})
                    </span>
                    <span>{formatDateTime(al.createdAt, locale)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Alert Inspector */}
          <div className="lg:col-span-7">
            {detailQuery.isLoading || !detail ? (
              <LoadingState />
            ) : (
              <Card>
                <CardHeader>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle>{detail.student.fullName}</CardTitle>
                      <StatusBadge status={detail.eventType} />
                      <StatusBadge status={detail.status} />
                    </div>
                    <CardDescription>
                      <span dir="ltr" className="inline-block">
                        {detail.student.phone} • {detail.student.studentProfile?.studentCode ?? detail.studentId}
                      </span>{' '}
                      •{' '}
                      <Link
                        href={`/admin/students/${detail.studentId}`}
                        className="font-semibold text-brand-700 hover:underline"
                      >
                        {t.students.profileTitle}
                      </Link>
                    </CardDescription>
                  </div>
                  <div className="text-end">
                    <p className="text-[11px] text-slate-500">{t.security.riskScore}</p>
                    <p
                      className={cn(
                        'text-2xl font-extrabold tabular-nums',
                        detail.riskScore >= 75 ? 'text-rose-600' : 'text-amber-600',
                      )}
                    >
                      {detail.riskScore}/100
                    </p>
                  </div>
                </CardHeader>

                <CardContent className="space-y-5">
                  {detail.eventType === 'REINSTALL' && (
                    <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                      <p>{t.security.reinstallNotice}</p>
                    </div>
                  )}

                  {/* Existing vs Attempted Device Comparison */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                        <Smartphone className="h-4 w-4" />
                        {t.security.existingDevice}
                      </p>
                      {detail.existingBinding ? (
                        <div className="space-y-1 text-xs text-slate-700">
                          <p className="font-semibold text-slate-900">
                            {detail.existingBinding.deviceManufacturer ?? ''}{' '}
                            {detail.existingBinding.deviceModel}
                          </p>
                          <p>
                            {detail.existingBinding.platform} {detail.existingBinding.osVersion}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 truncate">
                            ID: {detail.existingBinding.appInstanceId}
                          </p>
                          <div className="pt-1 flex flex-wrap gap-1.5">
                            <StatusBadge status={detail.existingBinding.status} />
                            <StatusBadge status={detail.existingBinding.attestationStatus} />
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">—</p>
                      )}
                    </div>

                    <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 space-y-1.5">
                      <p className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                        <ShieldAlert className="h-4 w-4" />
                        {t.security.attemptedDevice}
                      </p>
                      <div className="space-y-1 text-xs text-slate-700">
                        <p className="font-semibold text-slate-900">
                          {detail.deviceManufacturer ?? ''} {detail.deviceModel ?? '—'}
                        </p>
                        <p>
                          {detail.platform ?? '—'} {detail.osVersion ?? ''}
                        </p>
                        <p className="font-mono text-[11px] text-slate-500 truncate">
                          ID: {detail.attemptedAppInstanceId ?? '—'}
                        </p>
                        <p className="flex items-center gap-1.5 font-mono text-[11px] text-slate-600">
                          <Globe className="h-3.5 w-3.5" />
                          {detail.ipAddress} {detail.countryCode ? `(${detail.countryCode})` : ''}
                        </p>
                        <div className="pt-1">
                          <StatusBadge status={detail.attestationStatus} />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Three Audited Admin Actions */}
                  {detail.status === 'OPEN' ? (
                    <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                      <p className="text-xs font-bold text-slate-700">
                        {locale === 'ar'
                          ? 'قرارات الإدارة الفورية (تُسجل في سجل التدقيق)'
                          : 'Audited Administrative Resolution Actions'}
                      </p>
                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                        <Button
                          variant="warning"
                          onClick={() =>
                            setPendingAction({ alert: detail, type: 'approve-reset' })
                          }
                        >
                          <RotateCcw className="h-4 w-4" />
                          {t.security.actionApproveReset}
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setPendingAction({ alert: detail, type: 'keep-blocked' })
                          }
                        >
                          <ShieldOff className="h-4 w-4" />
                          {t.security.actionKeepBlocked}
                        </Button>
                        <Button
                          variant="danger"
                          onClick={() =>
                            setPendingAction({ alert: detail, type: 'permanently-ban' })
                          }
                        >
                          <Ban className="h-4 w-4" />
                          {t.security.actionPermanentlyBan}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700 space-y-1">
                      <p className="font-semibold flex items-center gap-1.5 text-slate-900">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        {locale === 'ar' ? 'تم إغلاق هذا التنبيه' : 'Alert Resolved'} (
                        {formatDateTime(detail.resolvedAt, locale)})
                      </p>
                      {detail.resolutionNote && <p>{detail.resolutionNote}</p>}
                    </div>
                  )}

                  {/* Risk Signals Breakdown */}
                  <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
                    <p className="mb-2 text-xs font-bold text-slate-700">
                      {locale === 'ar' ? 'تحليل الإشارات الأمنية (خادم الخلفية)' : 'Server Risk Signals'}
                    </p>
                    <pre
                      dir="ltr"
                      className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-[11px] text-emerald-300"
                    >
                      {JSON.stringify(detail.riskSignals, null, 2)}
                    </pre>
                  </div>

                  {/* Previous Security Incidents */}
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">
                      {t.security.previousIncidents} ({detail.previousIncidentsCount ?? 0})
                    </p>
                    {!detail.previousIncidents || detail.previousIncidents.length === 0 ? (
                      <p className="text-xs text-slate-400">{t.common.noData}</p>
                    ) : (
                      <div className="space-y-1.5">
                        {detail.previousIncidents.map((prev) => (
                          <div
                            key={prev.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2">
                              <StatusBadge status={prev.eventType} />
                              <StatusBadge status={prev.status} />
                              <span className="text-slate-600">{prev.deviceModel ?? '—'}</span>
                            </div>
                            <span className="text-slate-400">
                              {formatDateTime(prev.createdAt, locale)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Confirmation Dialog for all 3 destructive/security actions */}
      {pendingAction && (
        <ConfirmReasonDialog
          open={Boolean(pendingAction)}
          onOpenChange={(open) => !open && setPendingAction(null)}
          title={actionMeta[pendingAction.type].title}
          description={actionMeta[pendingAction.type].desc}
          confirmLabel={actionMeta[pendingAction.type].label}
          confirmVariant={actionMeta[pendingAction.type].variant}
          loading={resolveMutation.isPending}
          onConfirm={(reason) =>
            resolveMutation.mutate({
              alertId: pendingAction.alert.id,
              type: pendingAction.type,
              reason,
            })
          }
        />
      )}
    </div>
  );
}
