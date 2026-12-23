'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPatch, authFetchMe, ApiClientError } from '@/lib/api-client';
import { useLocale } from '@/localization/locale-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
  LoadingState,
  Textarea,
  useToast,
} from '@/components/ui/primitives';

interface AssistantDelegationRow {
  id: string;
  assistantUserId: string;
  permissions: string[];
  isActive: boolean;
  assistantUser: { id: string; fullName: string; phone: string; email: string | null };
}

export function InstructorProfileManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const meQuery = useQuery({ queryKey: ['auth-me'], queryFn: authFetchMe });
  const instructor = meQuery.data?.instructorProfile;

  const [displayNameAr, setDisplayNameAr] = useState('');
  const [specializationAr, setSpecializationAr] = useState('');
  const [bioAr, setBioAr] = useState('');

  useEffect(() => {
    if (instructor) {
      setDisplayNameAr(instructor.displayNameAr);
      setSpecializationAr(instructor.specializationAr);
      setBioAr(instructor.bioAr ?? '');
    }
  }, [instructor]);

  const assistantsQuery = useQuery<AssistantDelegationRow[]>({
    queryKey: ['instructor-assistants', instructor?.id],
    queryFn: () => apiGet<AssistantDelegationRow[]>(`instructors/${instructor!.id}/assistants`),
    enabled: Boolean(instructor?.id),
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      apiPatch(`instructors/${instructor!.id}`, {
        displayNameAr,
        specializationAr,
        bioAr,
      }),
    onSuccess: () => {
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تم حفظ الملف الشخصي' : 'Profile saved' });
      void queryClient.invalidateQueries({ queryKey: ['auth-me'] });
    },
    onError: (err) =>
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      }),
  });

  if (meQuery.isLoading) return <LoadingState />;
  if (!instructor) {
    return (
      <EmptyState
        title={
          locale === 'ar'
            ? 'هذا الحساب مسجل كمساعد مفوض وليس كمحاضر رئيسي'
            : 'Signed in as a delegated assistant'
        }
      />
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.nav.myProfile}</h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{instructor.displayNameAr}</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="space-y-4"
          >
            <div>
              <Label>{locale === 'ar' ? 'الاسم المعروض للطلاب' : 'Display Name (AR)'}</Label>
              <Input
                required
                value={displayNameAr}
                onChange={(e) => setDisplayNameAr(e.target.value)}
              />
            </div>
            <div>
              <Label>{t.instructors.specialization}</Label>
              <Input
                required
                value={specializationAr}
                onChange={(e) => setSpecializationAr(e.target.value)}
              />
            </div>
            <div>
              <Label>{t.instructors.bio}</Label>
              <Textarea rows={4} value={bioAr} onChange={(e) => setBioAr(e.target.value)} />
            </div>
            <Button type="submit" loading={saveMutation.isPending}>
              {t.common.save}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t.instructors.assistantsTitle}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {(assistantsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState />
          ) : (
            assistantsQuery.data!.map((a) => (
              <div
                key={a.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 p-3.5"
              >
                <div>
                  <p className="font-semibold text-sm text-slate-900">{a.assistantUser.fullName}</p>
                  <p className="text-xs text-slate-500" dir="ltr">
                    {a.assistantUser.phone}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {a.permissions.map((perm) => (
                    <Badge key={perm} tone="indigo">
                      {perm}
                    </Badge>
                  ))}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  );
}
