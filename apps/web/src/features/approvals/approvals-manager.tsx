'use client';

import React, { useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Plus, Receipt, Trash2, UserCheck, XCircle } from 'lucide-react';
import { apiGetPaginated, apiPatch, apiPost, ApiClientError } from '@/lib/api-client';
import { formatCurrency, formatDateTime } from '@/lib/formatters';
import type { CourseItem, PaymentRecordItem } from '@/lib/types';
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
  Input,
  Label,
  LoadingState,
  Modal,
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from '@/components/ui/primitives';

interface PendingStudentItem {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  status: string;
  createdAt: string;
  studentProfile: {
    studentCode: string;
    university: string;
    faculty: string | null;
    academicYear: string;
  } | null;
  paymentRecords: Array<{
    id: string;
    amount: string;
    currency: string;
    paymentMethod: string;
    reference: string;
    verificationStatus: string;
    course: { id: string; titleAr: string; titleEn: string | null } | null;
  }>;
}

interface CourseAssignmentDraft {
  courseId: string;
  expiresAt: string;
  paymentRecordId: string;
}

export function ApprovalsManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [approveTarget, setApproveTarget] = useState<PendingStudentItem | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PendingStudentItem | null>(null);
  const [assignments, setAssignments] = useState<CourseAssignmentDraft[]>([]);
  const [approvalNote, setApprovalNote] = useState('');

  const [paymentAction, setPaymentAction] = useState<{
    payment: PaymentRecordItem;
    status: 'VERIFIED' | 'REJECTED';
  } | null>(null);

  const pendingStudentsQuery = useQuery({
    queryKey: ['approvals', 'pending-students'],
    queryFn: () =>
      apiGetPaginated<PendingStudentItem>('approvals/pending-students', { page: 1, limit: 50 }),
  });

  const pendingPaymentsQuery = useQuery({
    queryKey: ['payments', 'pending'],
    queryFn: () =>
      apiGetPaginated<PaymentRecordItem>('payments', {
        verificationStatus: 'PENDING',
        page: 1,
        limit: 50,
      }),
  });

  const coursesQuery = useQuery({
    queryKey: ['courses', 'all-for-assign'],
    queryFn: () => apiGetPaginated<CourseItem>('courses', { limit: 100 }),
  });

  const approveMutation = useMutation({
    mutationFn: (payload: {
      studentId: string;
      note?: string;
      enrollments: Array<{ courseId: string; expiresAt?: string; paymentRecordId?: string }>;
    }) =>
      apiPost(`approvals/students/${payload.studentId}/approve`, {
        note: payload.note,
        enrollments: payload.enrollments,
      }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم اعتماد الطالب وتفعيل الكورسات المحددة' : 'Student approved successfully',
      });
      setApproveTarget(null);
      setAssignments([]);
      setApprovalNote('');
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['students'] });
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: ({ studentId, reason }: { studentId: string; reason: string }) =>
      apiPost(`approvals/students/${studentId}/reject`, { reason }),
    onSuccess: () => {
      pushToast({
        tone: 'info',
        title: locale === 'ar' ? 'تم رفض طلب التسجيل وتوثيق السبب' : 'Registration rejected',
      });
      setRejectTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-overview'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const verifyPaymentMutation = useMutation({
    mutationFn: ({
      paymentId,
      verificationStatus,
      note,
    }: {
      paymentId: string;
      verificationStatus: 'VERIFIED' | 'REJECTED';
      note: string;
    }) => apiPatch(`payments/${paymentId}/verify`, { verificationStatus, note }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم تحديث حالة التحقق من الدفع' : 'Payment verification saved',
      });
      setPaymentAction(null);
      void queryClient.invalidateQueries({ queryKey: ['payments'] });
      void queryClient.invalidateQueries({ queryKey: ['approvals'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const openApproveDialog = (student: PendingStudentItem) => {
    setApproveTarget(student);
    setApprovalNote('');
    const prefilled: CourseAssignmentDraft[] = student.paymentRecords
      .filter((p) => p.course)
      .map((p) => ({
        courseId: p.course!.id,
        expiresAt: '',
        paymentRecordId: p.id,
      }));
    setAssignments(prefilled);
  };

  const addAssignmentRow = () => {
    const firstCourseId = coursesQuery.data?.data[0]?.id ?? '';
    setAssignments((prev) => [
      ...prev,
      { courseId: firstCourseId, expiresAt: '', paymentRecordId: '' },
    ]);
  };

  const handleConfirmApprove = (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    const validEnrollments = assignments
      .filter((a) => a.courseId)
      .map((a) => ({
        courseId: a.courseId,
        ...(a.expiresAt ? { expiresAt: new Date(a.expiresAt).toISOString() } : {}),
        ...(a.paymentRecordId ? { paymentRecordId: a.paymentRecordId } : {}),
      }));
    approveMutation.mutate({
      studentId: approveTarget.id,
      note: approvalNote.trim() || undefined,
      enrollments: validEnrollments,
    });
  };

  const pendingStudents = pendingStudentsQuery.data?.data ?? [];
  const pendingPayments = pendingPaymentsQuery.data?.data ?? [];
  const allCourses = coursesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.approvals.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.approvals.subtitle}</p>
      </div>

      <Tabs.Root defaultValue="accounts" className="space-y-4">
        <Tabs.List className="inline-flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs">
          <Tabs.Trigger
            value="accounts"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 transition-colors data-[state=active]:bg-brand-600 data-[state=active]:text-white"
          >
            <UserCheck className="h-4 w-4" />
            {t.approvals.pendingAccountsTab}
            <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs tabular-nums">
              {pendingStudents.length}
            </span>
          </Tabs.Trigger>
          <Tabs.Trigger
            value="payments"
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 transition-colors data-[state=active]:bg-brand-600 data-[state=active]:text-white"
          >
            <Receipt className="h-4 w-4" />
            {t.approvals.pendingPaymentsTab}
            <span className="rounded-full bg-black/10 px-2 py-0.5 text-xs tabular-nums">
              {pendingPayments.length}
            </span>
          </Tabs.Trigger>
        </Tabs.List>

        {/* Tab 1: Pending Student Registrations */}
        <Tabs.Content value="accounts">
          {pendingStudentsQuery.isLoading ? (
            <LoadingState />
          ) : pendingStudentsQuery.isError ? (
            <ErrorState onRetry={() => void pendingStudentsQuery.refetch()} />
          ) : pendingStudents.length === 0 ? (
            <EmptyState title={t.approvals.noPendingStudents} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{t.approvals.pendingAccountsTab}</CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.university}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.paymentReference}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingStudents.map((st) => (
                      <tr key={st.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{st.fullName}</p>
                          <p className="text-xs text-slate-500 tabular-nums" dir="ltr">
                            {st.phone} • {st.studentProfile?.studentCode}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">
                          <p className="font-medium">{st.studentProfile?.university ?? '—'}</p>
                          <p className="text-slate-500">{st.studentProfile?.academicYear ?? ''}</p>
                        </td>
                        <td className="px-4 py-3.5 text-xs">
                          {st.paymentRecords.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="space-y-1">
                              {st.paymentRecords.map((pr) => (
                                <div key={pr.id} className="flex items-center gap-1.5">
                                  <span className="font-mono font-semibold text-slate-700">
                                    {pr.reference}
                                  </span>
                                  <span className="text-slate-500">
                                    ({formatCurrency(pr.amount, pr.currency, locale)})
                                  </span>
                                  <StatusBadge status={pr.verificationStatus} />
                                </div>
                              ))}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(st.createdAt, locale)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            <Button size="sm" onClick={() => openApproveDialog(st)}>
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              {t.approvals.approveAndAssign}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-rose-700 border-rose-200 hover:bg-rose-50"
                              onClick={() => setRejectTarget(st)}
                            >
                              <XCircle className="h-3.5 w-3.5" />
                              {t.approvals.rejectRegistration}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </Tabs.Content>

        {/* Tab 2: Pending Manual Payments */}
        <Tabs.Content value="payments">
          {pendingPaymentsQuery.isLoading ? (
            <LoadingState />
          ) : pendingPaymentsQuery.isError ? (
            <ErrorState onRetry={() => void pendingPaymentsQuery.refetch()} />
          ) : pendingPayments.length === 0 ? (
            <EmptyState title={t.approvals.noPendingPayments} />
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>{t.approvals.pendingPaymentsTab}</CardTitle>
              </CardHeader>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.paymentReference}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.paymentMethod}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.approvals.amount}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                      <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pendingPayments.map((pr) => (
                      <tr key={pr.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-slate-900">{pr.student.fullName}</p>
                          <p className="text-xs text-slate-500" dir="ltr">
                            {pr.student.phone}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs font-semibold text-slate-800">
                          {pr.reference}
                          {pr.course && (
                            <p className="font-sans font-normal text-slate-500 mt-0.5">
                              {pr.course.titleAr}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-700">{pr.paymentMethod}</td>
                        <td className="px-4 py-3.5 font-semibold tabular-nums text-slate-900">
                          {formatCurrency(pr.amount, pr.currency, locale)}
                        </td>
                        <td className="px-4 py-3.5 text-xs text-slate-500">
                          {formatDateTime(pr.createdAt, locale)}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              size="sm"
                              onClick={() =>
                                setPaymentAction({ payment: pr, status: 'VERIFIED' })
                              }
                            >
                              {t.approvals.verifyPayment}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-rose-700 border-rose-200 hover:bg-rose-50"
                              onClick={() =>
                                setPaymentAction({ payment: pr, status: 'REJECTED' })
                              }
                            >
                              {t.approvals.rejectPayment}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}
        </Tabs.Content>
      </Tabs.Root>

      {/* Approve Student & Course-Specific Grant Modal */}
      <Modal
        open={Boolean(approveTarget)}
        onOpenChange={(open) => !open && setApproveTarget(null)}
        title={t.approvals.assignCoursesTitle}
        description={approveTarget ? `${approveTarget.fullName} (${approveTarget.phone})` : ''}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleConfirmApprove} className="space-y-4">
          <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-3.5 text-xs text-brand-900">
            {t.approvals.assignCoursesHint}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label className="mb-0">{t.approvals.selectCourse}</Label>
              <Button type="button" size="sm" variant="outline" onClick={addAssignmentRow}>
                <Plus className="h-3.5 w-3.5" />
                {t.approvals.selectCourse}
              </Button>
            </div>

            {assignments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
                {locale === 'ar'
                  ? 'سيتم تفعيل حساب الطالب بدون فتح أي كورس حالياً (يمكنك إضافة كورس من الزر أعلاه).'
                  : 'Account will be activated with zero initial courses (add specific courses above).'}
              </p>
            ) : (
              assignments.map((row, index) => (
                <div
                  key={index}
                  className="grid grid-cols-1 gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 items-end"
                >
                  <div className="sm:col-span-6">
                    <Label>{t.nav.courses}</Label>
                    <Select
                      value={row.courseId}
                      onChange={(e) =>
                        setAssignments((prev) =>
                          prev.map((item, idx) =>
                            idx === index ? { ...item, courseId: e.target.value } : item,
                          ),
                        )
                      }
                    >
                      <option value="">—</option>
                      {allCourses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.titleAr} ({c.instructor.displayNameAr})
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="sm:col-span-5">
                    <Label>{t.approvals.expiryDate}</Label>
                    <Input
                      type="date"
                      value={row.expiresAt}
                      onChange={(e) =>
                        setAssignments((prev) =>
                          prev.map((item, idx) =>
                            idx === index ? { ...item, expiresAt: e.target.value } : item,
                          ),
                        )
                      }
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={t.common.delete}
                      onClick={() =>
                        setAssignments((prev) => prev.filter((_, idx) => idx !== index))
                      }
                      className="text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div>
            <Label htmlFor="approval-note">{t.common.note}</Label>
            <Textarea
              id="approval-note"
              rows={2}
              value={approvalNote}
              onChange={(e) => setApprovalNote(e.target.value)}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setApproveTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={approveMutation.isPending}>
              {t.approvals.approveAndAssign}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reject Student Dialog */}
      <ConfirmReasonDialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => !open && setRejectTarget(null)}
        title={t.approvals.rejectRegistration}
        description={rejectTarget ? `${rejectTarget.fullName} — ${rejectTarget.phone}` : ''}
        confirmLabel={t.approvals.rejectRegistration}
        confirmVariant="danger"
        loading={rejectMutation.isPending}
        onConfirm={(reason) => {
          if (rejectTarget) {
            rejectMutation.mutate({ studentId: rejectTarget.id, reason });
          }
        }}
      />

      {/* Verify / Reject Manual Payment Dialog */}
      <ConfirmReasonDialog
        open={Boolean(paymentAction)}
        onOpenChange={(open) => !open && setPaymentAction(null)}
        title={
          paymentAction?.status === 'VERIFIED'
            ? t.approvals.verifyPayment
            : t.approvals.rejectPayment
        }
        description={
          paymentAction
            ? `${paymentAction.payment.student.fullName} • ${paymentAction.payment.reference} (${formatCurrency(paymentAction.payment.amount, paymentAction.payment.currency, locale)})`
            : ''
        }
        confirmLabel={
          paymentAction?.status === 'VERIFIED'
            ? t.approvals.verifyPayment
            : t.approvals.rejectPayment
        }
        confirmVariant={paymentAction?.status === 'VERIFIED' ? 'primary' : 'danger'}
        loading={verifyPaymentMutation.isPending}
        onConfirm={(note) => {
          if (paymentAction) {
            verifyPaymentMutation.mutate({
              paymentId: paymentAction.payment.id,
              verificationStatus: paymentAction.status,
              note,
            });
          }
        }}
      />
    </div>
  );
}
