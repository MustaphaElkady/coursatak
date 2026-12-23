'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Plus } from 'lucide-react';
import { apiGet, apiPatch, apiPost, ApiClientError } from '@/lib/api-client';
import type { SubjectItem } from '@/lib/types';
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
  Switch,
  Textarea,
  useToast,
} from '@/components/ui/primitives';

export function SubjectsManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');

  const query = useQuery<SubjectItem[]>({
    queryKey: ['subjects'],
    queryFn: () => apiGet<SubjectItem[]>('subjects'),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiPost('subjects', {
        nameAr,
        nameEn: nameEn || undefined,
        slug: slug.trim().toLowerCase(),
        descriptionAr: descriptionAr || undefined,
      }),
    onSuccess: () => {
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تمت إضافة المادة بنجاح' : 'Subject added' });
      setOpen(false);
      setNameAr('');
      setNameEn('');
      setSlug('');
      setDescriptionAr('');
      void queryClient.invalidateQueries({ queryKey: ['subjects'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiPatch(`subjects/${id}`, { isActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['subjects'] });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.nav.subjects}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {locale === 'ar'
              ? 'إدارة التخصصات الدراسية (الكيمياء أولاً مع جاهزية إضافة أي مواد جامعية أخرى)'
              : 'Manage academic subjects (Chemistry first, expandable to unlimited subjects)'}
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          {t.common.create}
        </Button>
      </div>

      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState onRetry={() => void query.refetch()} />
      ) : (query.data?.length ?? 0) === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {query.data!.map((sub) => (
            <Card key={sub.id}>
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="rounded-xl bg-brand-50 p-2.5 text-brand-700">
                      <FlaskConical className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="font-bold text-slate-900">{sub.nameAr}</h3>
                      <p className="text-xs text-slate-500" dir="ltr">
                        {sub.nameEn ?? ''} • /{sub.slug}
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={sub.isActive}
                    onCheckedChange={(checked) =>
                      toggleMutation.mutate({ id: sub.id, isActive: checked })
                    }
                  />
                </div>
                {sub.descriptionAr && (
                  <p className="text-xs text-slate-600 line-clamp-2">{sub.descriptionAr}</p>
                )}
                <Badge tone="sky">
                  {t.instructors.coursesCount}: {sub._count?.courses ?? 0}
                </Badge>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Modal open={open} onOpenChange={setOpen} title={t.nav.subjects}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>{locale === 'ar' ? 'اسم المادة (عربي)' : 'Subject Name (AR)'}</Label>
            <Input required value={nameAr} onChange={(e) => setNameAr(e.target.value)} placeholder="الفيزياء الجامعية" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{locale === 'ar' ? 'الاسم بالإنجليزية' : 'Subject Name (EN)'}</Label>
              <Input dir="ltr" value={nameEn} onChange={(e) => setNameEn(e.target.value)} placeholder="Physics" />
            </div>
            <div>
              <Label>Slug</Label>
              <Input
                dir="ltr"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="physics"
              />
            </div>
          </div>
          <div>
            <Label>{locale === 'ar' ? 'الوصف' : 'Description'}</Label>
            <Textarea rows={2} value={descriptionAr} onChange={(e) => setDescriptionAr(e.target.value)} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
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
