'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { BookOpen, Plus, UserCheck, UserX } from 'lucide-react';
import { apiGet, apiPatch, apiPost, ApiClientError, authFetchMe } from '@/lib/api-client';
import type { InstructorItem } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  Modal,
  StatusBadge,
  Textarea,
  useToast,
} from '@/components/ui/primitives';

const createInstructorSchema = z.object({
  fullName: z.string().trim().min(2),
  phone: z.string().trim().regex(/^\+[1-9]\d{7,14}$/, 'صيغة الهاتف يجب أن تبدأ بـ + مثل +201012345678'),
  email: z.string().email().optional().or(z.literal('')),
  password: z.string().min(8),
  displayNameAr: z.string().trim().min(2),
  displayNameEn: z.string().optional(),
  specializationAr: z.string().trim().min(2),
  bioAr: z.string().optional(),
});

type CreateInstructorForm = z.infer<typeof createInstructorSchema>;

export function InstructorsManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);

  const meQuery = useQuery({ queryKey: ['auth-me'], queryFn: authFetchMe });
  const isSuperAdmin = meQuery.data?.roles.includes('SUPER_ADMIN' as never) ?? false;

  const query = useQuery<InstructorItem[]>({
    queryKey: ['instructors'],
    queryFn: () => apiGet<InstructorItem[]>('instructors'),
  });

  const form = useForm<CreateInstructorForm>({
    resolver: zodResolver(createInstructorSchema),
    defaultValues: {
      fullName: '',
      phone: '+20',
      email: '',
      password: '',
      displayNameAr: '',
      displayNameEn: '',
      specializationAr: 'الكيمياء',
      bioAr: '',
    },
  });

  const createMutation = useMutation({
    mutationFn: (values: CreateInstructorForm) =>
      apiPost('instructors', {
        ...values,
        email: values.email || undefined,
      }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تمت إضافة المحاضر بنجاح' : 'Instructor provisioned',
      });
      setCreateOpen(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['instructors'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'INACTIVE' }) =>
      apiPatch(`instructors/${id}/status`, { status }),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم تحديث حالة المحاضر' : 'Instructor status updated',
      });
      void queryClient.invalidateQueries({ queryKey: ['instructors'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.instructors.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.instructors.subtitle}</p>
        </div>
        {isSuperAdmin && (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            {t.instructors.newInstructor}
          </Button>
        )}
      </div>

      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (query.data?.length ?? 0) === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {query.data!.map((inst) => (
            <Card key={inst.id}>
              <CardContent className="p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-bold text-slate-900">
                      {inst.displayNameAr}
                    </h3>
                    <p className="text-xs font-medium text-brand-700">{inst.specializationAr}</p>
                    <p className="mt-1 text-xs text-slate-500 tabular-nums" dir="ltr">
                      {inst.user.phone} {inst.user.email ? `• ${inst.user.email}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={inst.status} />
                </div>

                {inst.bioAr && (
                  <p className="line-clamp-2 text-xs text-slate-600">{inst.bioAr}</p>
                )}

                <div className="flex items-center justify-between border-t border-slate-100 pt-3">
                  <Badge tone="sky" className="gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" />
                    {t.instructors.coursesCount}: {inst._count?.courses ?? 0}
                  </Badge>
                  {isSuperAdmin && (
                    <Button
                      size="sm"
                      variant="outline"
                      loading={statusMutation.isPending}
                      onClick={() =>
                        statusMutation.mutate({
                          id: inst.id,
                          status: inst.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE',
                        })
                      }
                    >
                      {inst.status === 'ACTIVE' ? (
                        <>
                          <UserX className="h-3.5 w-3.5" />
                          {t.instructors.deactivate}
                        </>
                      ) : (
                        <>
                          <UserCheck className="h-3.5 w-3.5" />
                          {t.instructors.activate}
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t.instructors.newInstructor}
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={form.handleSubmit((vals) => createMutation.mutate(vals))}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>{t.students.fullName}</Label>
              <Input {...form.register('fullName')} placeholder="د. كريم محمود" />
            </div>
            <div>
              <Label>{locale === 'ar' ? 'الاسم المعروض للطلاب (عربي)' : 'Display Name (AR)'}</Label>
              <Input {...form.register('displayNameAr')} placeholder="د. كريم محمود" />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>{t.students.phone}</Label>
              <Input dir="ltr" {...form.register('phone')} placeholder="+201012345678" />
              {form.formState.errors.phone && (
                <p className="mt-1 text-xs text-rose-600">{form.formState.errors.phone.message}</p>
              )}
            </div>
            <div>
              <Label>{locale === 'ar' ? 'البريد الإلكتروني (اختياري)' : 'Email (optional)'}</Label>
              <Input dir="ltr" type="email" {...form.register('email')} />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>{t.instructors.specialization}</Label>
              <Input {...form.register('specializationAr')} placeholder="الكيمياء العضوية" />
            </div>
            <div>
              <Label>{t.auth.passwordLabel}</Label>
              <Input type="password" {...form.register('password')} />
            </div>
          </div>

          <div>
            <Label>{t.instructors.bio}</Label>
            <Textarea rows={3} {...form.register('bioAr')} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={createMutation.isPending}>
              {t.common.create}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
