'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, History, Plus } from 'lucide-react';
import { apiGet, apiGetPaginated, apiPost, ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/formatters';
import type { CourseItem, EnrollmentItem, StudentListItem } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Button,
  Card,
  CardContent,
  ConfirmReasonDialog,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  Modal,
  Select,
  StatusBadge,
  useToast,
} from '@/components/ui/primitives';

interface EnrollmentHistoryRow {
  id: string;
  previousStatus: string | null;
  newStatus: string;
  reason: string | null;
  createdAt: string;
  changedBy: { id: string; fullName: string } | null;
}

export function EnrollmentsManager({ portal }: { portal: 'admin' | 'instructor' }) {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [grantOpen, setGrantOpen] = useState(false);
  const [grantStudentId, setGrantStudentId] = useState('');
  const [grantCourseId, setGrantCourseId] = useState('');
  const [grantExpiresAt, setGrantExpiresAt] = useState('');
  const [revokeTarget, setRevokeTarget] = useState<EnrollmentItem | null>(null);
  const [historyId, setHistoryId] = useState<string | null>(null);

  const enrollmentsQuery = useQuery({
    queryKey: ['enrollments', portal, { statusFilter, page }],
    queryFn: () =>
      apiGetPaginated<EnrollmentItem>('enrollments', {
        status: statusFilter || undefined,
        page,
        limit: 20,
      }),
  });

  const studentsQuery = useQuery({
    queryKey: ['students', 'for-grant'],
    queryFn: () => apiGetPaginated<StudentListItem>('students', { status: 'ACTIVE', limit: 100 }),
    enabled: portal === 'admin' && grantOpen,
  });

  const coursesQuery = useQuery({
    queryKey: ['courses', 'for-grant'],
    queryFn: () => apiGetPaginated<CourseItem>('courses', { limit: 100 }),
    enabled: portal === 'admin' && grantOpen,
  });

  const historyQuery = useQuery<EnrollmentHistoryRow[]>({
    queryKey: ['enrollment-history', historyId],
    queryFn: () => apiGet<EnrollmentHistoryRow[]>(`enrollments/${historyId}/history`),
    enabled: Boolean(historyId) && portal === 'admin',
  });

  const grantMutation = useMutation({
    mutationFn: () =>
      apiPost('enrollments', {
        studentId: grantStudentId,
        courseId: grantCourseId,
        ...(grantExpiresAt ? { expiresAt: new Date(grantExpiresAt).toISOString() } : {}),
        activateImmediately: true,
      }),
    onSuccess: () => {
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تم تفعيل الاشتراك للطالب' : 'Enrollment granted' });
      setGrantOpen(false);
      setGrantStudentId('');
      setGrantCourseId('');
      setGrantExpiresAt('');
      void queryClient.invalidateQueries({ queryKey: ['enrollments'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const approveMutation = useMutation({
    mutationFn: (id: string) => apiPost(`enrollments/${id}/approve`, {}),
    onSuccess: () => {
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تم تفعيل الاشتراك' : 'Enrollment approved' });
      void queryClient.invalidateQueries({ queryKey: ['enrollments'] });
    },
  });

  const revokeMutation = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPost(`enrollments/${id}/revoke`, { reason }),
    onSuccess: () => {
      pushToast({
        tone: 'warning',
        title:
          locale === 'ar'
            ? 'تم إلغاء الاشتراك فوراً وإيقاف جلسات الفيديو النشطة'
            : 'Enrollment revoked immediately',
      });
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['enrollments'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const pagination =
    enrollmentsQuery.data?.meta?.pagination?.mode === 'page'
      ? enrollmentsQuery.data.meta.pagination
      : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {portal === 'admin' ? t.enrollments.title : t.nav.myEnrollments}
          </h1>
          <p className="mt-1 text-sm text-slate-500">{t.enrollments.subtitle}</p>
        </div>
        {portal === 'admin' && (
          <Button onClick={() => setGrantOpen(true)}>
            <Plus className="h-4 w-4" />
            {t.enrollments.grantEnrollment}
          </Button>
        )}
      </div>

      <div className="w-48">
        <Select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{t.common.all}</option>
          <option value="ACTIVE">{t.statuses.ACTIVE}</option>
          <option value="PENDING">{t.statuses.PENDING}</option>
          <option value="EXPIRED">{t.statuses.EXPIRED}</option>
          <option value="REVOKED">{t.statuses.REVOKED}</option>
        </Select>
      </div>

      {enrollmentsQuery.isLoading ? (
        <LoadingState />
      ) : enrollmentsQuery.isError ? (
        <ErrorState onRetry={() => void enrollmentsQuery.refetch()} />
      ) : (enrollmentsQuery.data?.data.length ?? 0) === 0 ? (
        <EmptyState />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.nav.courses}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.approvals.expiryDate}</th>
                  {portal === 'admin' && (
                    <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {enrollmentsQuery.data!.data.map((en) => (
                  <tr key={en.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-slate-900">{en.student.fullName}</p>
                      <p className="text-xs text-slate-500" dir="ltr">
                        {en.student.phone} • {en.student.studentProfile?.studentCode}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-medium text-slate-900">{en.course.titleAr}</p>
                      {en.course.instructor && (
                        <p className="text-xs text-slate-500">{en.course.instructor.displayNameAr}</p>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={en.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-600">
                      {en.expiresAt ? formatDateTime(en.expiresAt, locale) : t.enrollments.noExpiry}
                    </td>
                    {portal === 'admin' && (
                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {en.status === 'PENDING' && (
                            <Button
                              size="sm"
                              onClick={() => approveMutation.mutate(en.id)}
                              loading={approveMutation.isPending}
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t.enrollments.approveEnrollment}
                            </Button>
                          )}
                          {en.status === 'ACTIVE' && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-rose-700 border-rose-200 hover:bg-rose-50"
                              onClick={() => setRevokeTarget(en)}
                            >
                              <Ban className="h-3.5 w-3.5" />
                              {t.enrollments.revokeEnrollment}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setHistoryId(en.id)}
                            aria-label={t.enrollments.viewHistory}
                          >
                            <History className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
          {pagination && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
              <span>{t.common.totalRecords.replace('{total}', String(pagination.total))}</span>
              <div className="flex gap-2">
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

      {/* Grant Course Enrollment Modal */}
      <Modal open={grantOpen} onOpenChange={setGrantOpen} title={t.enrollments.grantEnrollment}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            grantMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>{t.roles.STUDENT}</Label>
            <Select required value={grantStudentId} onChange={(e) => setGrantStudentId(e.target.value)}>
              <option value="">—</option>
              {(studentsQuery.data?.data ?? []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.fullName} ({st.phone})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t.nav.courses}</Label>
            <Select required value={grantCourseId} onChange={(e) => setGrantCourseId(e.target.value)}>
              <option value="">—</option>
              {(coursesQuery.data?.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.titleAr} ({c.instructor.displayNameAr})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{t.approvals.expiryDate}</Label>
            <Input
              type="date"
              value={grantExpiresAt}
              onChange={(e) => setGrantExpiresAt(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setGrantOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={grantMutation.isPending}>
              {t.enrollments.grantEnrollment}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmReasonDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        title={t.enrollments.revokeEnrollment}
        description={
          revokeTarget ? `${revokeTarget.student.fullName} — ${revokeTarget.course.titleAr}` : ''
        }
        confirmLabel={t.enrollments.revokeEnrollment}
        confirmVariant="danger"
        loading={revokeMutation.isPending}
        onConfirm={(reason) => {
          if (revokeTarget) revokeMutation.mutate({ id: revokeTarget.id, reason });
        }}
      />

      <Modal
        open={Boolean(historyId)}
        onOpenChange={(open) => !open && setHistoryId(null)}
        title={t.enrollments.viewHistory}
      >
        {historyQuery.isLoading ? (
          <LoadingState />
        ) : (
          <div className="space-y-2.5">
            {(historyQuery.data ?? []).map((h) => (
              <div
                key={h.id}
                className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {h.previousStatus && <StatusBadge status={h.previousStatus} />}
                    <span>←</span>
                    <StatusBadge status={h.newStatus} />
                  </div>
                  <span className="text-slate-400">{formatDateTime(h.createdAt, locale)}</span>
                </div>
                {h.reason && <p className="text-slate-600">{h.reason}</p>}
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
