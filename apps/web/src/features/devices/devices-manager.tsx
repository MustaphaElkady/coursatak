'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Smartphone } from 'lucide-react';
import { apiGetPaginated, apiPost, ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/formatters';
import { useLocale } from '@/localization/locale-context';
import {
  Button,
  Card,
  CardContent,
  ConfirmReasonDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  Select,
  StatusBadge,
  useToast,
} from '@/components/ui/primitives';

interface DeviceRow {
  id: string;
  studentId: string;
  platform: string;
  deviceManufacturer: string | null;
  deviceModel: string;
  osVersion: string;
  appInstanceId: string;
  attestationStatus: string;
  status: string;
  firstBoundAt: string;
  lastSeenAt: string;
  lastIpAddress: string | null;
  student: {
    id: string;
    fullName: string;
    phone: string;
    status: string;
    studentProfile: { studentCode: string } | null;
  };
}

export function DevicesManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [status, setStatus] = useState('ACTIVE');
  const [platform, setPlatform] = useState('');
  const [page, setPage] = useState(1);
  const [revokeTarget, setRevokeTarget] = useState<DeviceRow | null>(null);

  const query = useQuery({
    queryKey: ['devices', { status, platform, page }],
    queryFn: () =>
      apiGetPaginated<DeviceRow>('devices', {
        status: status || undefined,
        platform: platform || undefined,
        page,
        limit: 20,
      }),
  });

  const revokeMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPost(`devices/${id}/revoke`, { reason }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم إلغاء ارتباط الجهاز وإيقاف جلساته' : 'Device revoked',
      });
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['devices'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const pagination =
    query.data?.meta?.pagination?.mode === 'page' ? query.data.meta.pagination : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.nav.devices}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {locale === 'ar'
            ? 'إدارة الأجهزة الموثقة المرتبطة بحسابات الطلاب وإعادة التعيين عند الحاجة'
            : 'Manage cryptographically bound student installations and execute audited resets'}
        </p>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="w-44">
          <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
            <option value="">{t.common.all}</option>
            <option value="ACTIVE">{t.statuses.ACTIVE}</option>
            <option value="REVOKED">{t.statuses.REVOKED}</option>
            <option value="BLOCKED">{t.statuses.BLOCKED}</option>
          </Select>
        </div>
        <div className="w-44">
          <Select value={platform} onChange={(e) => { setPlatform(e.target.value); setPage(1); }}>
            <option value="">{t.common.all}</option>
            <option value="ANDROID">Android</option>
            <option value="IOS">iOS</option>
          </Select>
        </div>
      </div>

      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.boundDevice}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.security.attestation}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.security.ipAddress}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data!.data.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <Link
                        href={`/admin/students/${d.studentId}`}
                        className="font-semibold text-slate-900 hover:text-brand-700"
                      >
                        {d.student.fullName}
                      </Link>
                      <p className="text-xs text-slate-500" dir="ltr">
                        {d.student.phone} • {d.student.studentProfile?.studentCode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="inline-flex items-center gap-1.5 font-medium text-slate-900">
                        <Smartphone className="h-4 w-4 text-brand-600" />
                        {d.deviceManufacturer ?? ''} {d.deviceModel} ({d.platform} {d.osVersion})
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTime(d.lastSeenAt, locale)}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={d.attestationStatus} />
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs">{d.lastIpAddress ?? '—'}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={d.status} />
                    </td>
                    <td className="px-4 py-3.5 text-end">
                      {d.status === 'ACTIVE' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-rose-700 border-rose-200 hover:bg-rose-50"
                          onClick={() => setRevokeTarget(d)}
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {locale === 'ar' ? 'إلغاء الارتباط' : 'Revoke'}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
          {pagination && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
              <span>{t.common.totalRecords.replace('{total}', String(pagination.total))}</span>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  {t.common.previous}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t.common.next}
                </Button>
              </div>
            </div>
          )}
        </Card>
      )}

      <ConfirmReasonDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title={t.security.actionApproveReset}
        description={
          revokeTarget
            ? `${revokeTarget.student.fullName} — ${revokeTarget.deviceModel} (${revokeTarget.platform})`
            : ''
        }
        confirmLabel={t.common.confirm}
        confirmVariant="warning"
        loading={revokeMutation.isPending}
        onConfirm={(reason) => {
          if (revokeTarget) revokeMutation.mutate({ id: revokeTarget.id, reason });
        }}
      />
    </div>
  );
}
