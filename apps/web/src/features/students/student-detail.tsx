'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Ban, PauseCircle, PlayCircle, RotateCcw, ShieldAlert } from 'lucide-react';
import { apiGet, apiPatch, apiPost, ApiClientError, authFetchMe } from '@/lib/api-client';
import { formatCurrency, formatDateTime } from '@/lib/formatters';
import { useLocale } from '@/localization/locale-context';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  ConfirmReasonDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
  useToast,
} from '@/components/ui/primitives';

interface StudentDetailData {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: string;
  statusReason: string | null;
  approvedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  studentProfile: {
    studentCode: string;
    university: string;
    faculty: string | null;
    academicYear: string;
  } | null;
  enrollments: Array<{
    id: string;
    status: string;
    expiresAt: string | null;
    createdAt: string;
    course: { id: string; titleAr: string; instructor: { displayNameAr: string } };
  }>;
  paymentRecords: Array<{
    id: string;
    amount: string;
    currency: string;
    paymentMethod: string;
    reference: string;
    verificationStatus: string;
    createdAt: string;
  }>;
  deviceBindings: Array<{
    id: string;
    platform: string;
    deviceModel: string;
    osVersion: string;
    attestationStatus: string;
    status: string;
    firstBoundAt: string;
    lastSeenAt: string;
    lastIpAddress: string | null;
  }>;
  securityAlerts: Array<{
    id: string;
    eventType: string;
    riskScore: number;
    status: string;
    deviceModel: string | null;
    ipAddress: string;
    createdAt: string;
    resolutionNote: string | null;
  }>;
}

export function StudentDetailView({ studentId }: { studentId: string }) {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [statusDialog, setStatusDialog] = useState<'SUSPENDED' | 'ACTIVE' | 'BANNED' | null>(null);
  const [revokeDeviceId, setRevokeDeviceId] = useState<string | null>(null);

  const meQuery = useQuery({ queryKey: ['auth-me'], queryFn: authFetchMe });
  const isSuperAdmin = meQuery.data?.roles.includes('SUPER_ADMIN' as never) ?? false;

  const query = useQuery<StudentDetailData>({
    queryKey: ['student-detail', studentId],
    queryFn: () => apiGet<StudentDetailData>(`students/${studentId}`),
  });

  const statusMutation = useMutation({
    mutationFn: ({ status, reason }: { status: string; reason: string }) =>
      apiPatch(`users/${studentId}/status`, { status, reason }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم تحديث حالة حساب الطالب بنجاح' : 'Account status updated',
      });
      setStatusDialog(null);
      void queryClient.invalidateQueries({ queryKey: ['student-detail', studentId] });
      void queryClient.invalidateQueries({ queryKey: ['students'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const revokeDeviceMutation = useMutation({
    mutationFn: ({ deviceId, reason }: { deviceId: string; reason: string }) =>
      apiPost(`devices/${deviceId}/revoke`, { reason }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم إلغاء ارتباط الجهاز بنجاح' : 'Device binding revoked',
      });
      setRevokeDeviceId(null);
      void queryClient.invalidateQueries({ queryKey: ['student-detail', studentId] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  if (query.isLoading) return <LoadingState />;
  if (query.isError) {
    return (
      <ErrorState
        message={query.error instanceof ApiClientError ? query.error.localized(locale) : undefined}
        onRetry={() => void query.refetch()}
      />
    );
  }

  const st = query.data!;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <Link
            href="/admin/students"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
          >
            <ArrowRight className="h-3.5 w-3.5 ltr:rotate-180" />
            {t.students.title}
          </Link>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">{st.fullName}</h1>
            <StatusBadge status={st.status} />
          </div>
          <p className="text-xs text-slate-500 tabular-nums" dir="ltr">
            {st.studentProfile?.studentCode} • {st.phone} {st.email ? `• ${st.email}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {st.status === 'ACTIVE' && (
            <Button variant="warning" size="sm" onClick={() => setStatusDialog('SUSPENDED')}>
              <PauseCircle className="h-4 w-4" />
              {t.students.suspendAccount}
            </Button>
          )}
          {st.status === 'SUSPENDED' && (
            <Button variant="primary" size="sm" onClick={() => setStatusDialog('ACTIVE')}>
              <PlayCircle className="h-4 w-4" />
              {t.students.reactivateAccount}
            </Button>
          )}
          {st.status !== 'BANNED' && (
            <Button variant="danger" size="sm" onClick={() => setStatusDialog('BANNED')}>
              <Ban className="h-4 w-4" />
              {t.students.banAccount}
            </Button>
          )}
          {st.status === 'BANNED' && isSuperAdmin && (
            <Button variant="outline" size="sm" onClick={() => setStatusDialog('ACTIVE')}>
              <RotateCcw className="h-4 w-4" />
              {t.students.unbanAccount}
            </Button>
          )}
        </div>
      </div>

      {/* Summary Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t.students.university}</p>
            <p className="mt-1 font-semibold text-slate-900">{st.studentProfile?.university ?? '—'}</p>
            <p className="text-xs text-slate-500">
              {st.studentProfile?.faculty ?? ''} {st.studentProfile?.academicYear ?? ''}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t.common.createdAt}</p>
            <p className="mt-1 font-semibold text-slate-900">{formatDateTime(st.createdAt, locale)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">
              {locale === 'ar' ? 'آخر تسجيل دخول' : 'Last Login'}
            </p>
            <p className="mt-1 font-semibold text-slate-900">{formatDateTime(st.lastLoginAt, locale)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4">
            <p className="text-xs text-slate-500">{t.common.note}</p>
            <p className="mt-1 text-sm text-slate-700">{st.statusReason || '—'}</p>
          </CardContent>
        </Card>
      </div>

      <Tabs.Root defaultValue="enrollments" className="space-y-4">
        <Tabs.List className="inline-flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5">
          {[
            { id: 'enrollments', label: `${t.students.enrollmentsTab} (${st.enrollments.length})` },
            { id: 'payments', label: `${t.students.paymentsTab} (${st.paymentRecords.length})` },
            { id: 'devices', label: `${t.students.devicesTab} (${st.deviceBindings.length})` },
            { id: 'security', label: `${t.students.securityTab} (${st.securityAlerts.length})` },
          ].map((tab) => (
            <Tabs.Trigger
              key={tab.id}
              value={tab.id}
              className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-brand-600 data-[state=active]:text-white"
            >
              {tab.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>

        <Tabs.Content value="enrollments">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              {st.enrollments.length === 0 ? (
                <div className="p-6">
                  <EmptyState />
                </div>
              ) : (
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.nav.courses}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.expiryDate}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {st.enrollments.map((en) => (
                      <tr key={en.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{en.course.titleAr}</p>
                          <p className="text-xs text-slate-500">{en.course.instructor.displayNameAr}</p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={en.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {en.expiresAt ? formatDateTime(en.expiresAt, locale) : t.enrollments.noExpiry}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateTime(en.createdAt, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </Tabs.Content>

        <Tabs.Content value="payments">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              {st.paymentRecords.length === 0 ? (
                <div className="p-6">
                  <EmptyState />
                </div>
              ) : (
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.paymentReference}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.paymentMethod}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.amount}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {st.paymentRecords.map((pr) => (
                      <tr key={pr.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold">{pr.reference}</td>
                        <td className="px-4 py-3 text-xs">{pr.paymentMethod}</td>
                        <td className="px-4 py-3 font-semibold tabular-nums">
                          {formatCurrency(pr.amount, pr.currency, locale)}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={pr.verificationStatus} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateTime(pr.createdAt, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </Tabs.Content>

        <Tabs.Content value="devices">
          <Card>
            <CardContent className="p-0 overflow-x-auto">
              {st.deviceBindings.length === 0 ? (
                <div className="p-6">
                  <EmptyState title={t.students.noDevice} />
                </div>
              ) : (
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.boundDevice}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.attestation}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.ipAddress}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {st.deviceBindings.map((d) => (
                      <tr key={d.id}>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">
                            {d.deviceModel} ({d.platform} {d.osVersion})
                          </p>
                          <p className="text-xs text-slate-500">
                            {formatDateTime(d.lastSeenAt, locale)}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={d.attestationStatus} />
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{d.lastIpAddress ?? '—'}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={d.status} />
                        </td>
                        <td className="px-4 py-3 text-end">
                          {d.status === 'ACTIVE' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-rose-700 border-rose-200 hover:bg-rose-50"
                              onClick={() => setRevokeDeviceId(d.id)}
                            >
                              {locale === 'ar' ? 'إلغاء الارتباط' : 'Revoke Binding'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </Tabs.Content>

        <Tabs.Content value="security">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-rose-600" />
                {t.students.securityTab}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 overflow-x-auto">
              {st.securityAlerts.length === 0 ? (
                <div className="p-6">
                  <EmptyState />
                </div>
              ) : (
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.eventClassification}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.attemptedDevice}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.riskScore}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {st.securityAlerts.map((al) => (
                      <tr key={al.id}>
                        <td className="px-4 py-3">
                          <StatusBadge status={al.eventType} />
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {al.deviceModel ?? '—'} • <span className="font-mono">{al.ipAddress}</span>
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums">{al.riskScore}/100</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={al.status} />
                          {al.resolutionNote && (
                            <p className="mt-0.5 text-[11px] text-slate-500">{al.resolutionNote}</p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {formatDateTime(al.createdAt, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </Tabs.Content>
      </Tabs.Root>

      <ConfirmReasonDialog
        open={Boolean(statusDialog)}
        onOpenChange={(open) => !open && setStatusDialog(null)}
        title={
          statusDialog === 'BANNED'
            ? t.students.banAccount
            : statusDialog === 'SUSPENDED'
              ? t.students.suspendAccount
              : t.students.reactivateAccount
        }
        description={`${st.fullName} (${st.phone})`}
        confirmLabel={t.common.confirm}
        confirmVariant={statusDialog === 'ACTIVE' ? 'primary' : 'danger'}
        loading={statusMutation.isPending}
        onConfirm={(reason) => {
          if (statusDialog) {
            statusMutation.mutate({ status: statusDialog, reason });
          }
        }}
      />

      <ConfirmReasonDialog
        open={Boolean(revokeDeviceId)}
        onOpenChange={(open) => !open && setRevokeDeviceId(null)}
        title={t.security.actionApproveReset}
        description={t.security.confirmApproveResetDesc}
        confirmLabel={t.common.confirm}
        confirmVariant="warning"
        loading={revokeDeviceMutation.isPending}
        onConfirm={(reason) => {
          if (revokeDeviceId) {
            revokeDeviceMutation.mutate({ deviceId: revokeDeviceId, reason });
          }
        }}
      />
    </div>
  );
}
