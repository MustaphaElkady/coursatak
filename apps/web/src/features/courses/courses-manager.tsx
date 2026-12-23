'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, BookOpen, CheckCircle2, FolderKanban, Plus } from 'lucide-react';
import { apiGet, apiGetPaginated, apiPatch, apiPost, ApiClientError } from '@/lib/api-client';
import { formatCurrency } from '@/lib/formatters';
import type { CourseItem, InstructorItem, SubjectItem } from '@/lib/types';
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
  Select,
  StatusBadge,
  Textarea,
  useToast,
} from '@/components/ui/primitives';

export function CoursesManager({ portal }: { portal: 'admin' | 'instructor' }) {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [subjectId, setSubjectId] = useState('');
  const [instructorId, setInstructorId] = useState('');
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [slug, setSlug] = useState('');
  const [descriptionAr, setDescriptionAr] = useState('');
  const [priceAmount, setPriceAmount] = useState('350.00');

  const coursesQuery = useQuery({
    queryKey: ['courses', portal, { search, statusFilter }],
    queryFn: () =>
      apiGetPaginated<CourseItem>('courses', {
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        mineOnly: portal === 'instructor' ? true : false,
        limit: 50,
      }),
  });

  const subjectsQuery = useQuery<SubjectItem[]>({
    queryKey: ['subjects'],
    queryFn: () => apiGet<SubjectItem[]>('subjects'),
  });

  const instructorsQuery = useQuery<InstructorItem[]>({
    queryKey: ['instructors'],
    queryFn: () => apiGet<InstructorItem[]>('instructors'),
    enabled: portal === 'admin',
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiPost<CourseItem>('courses', {
        subjectId: subjectId || subjectsQuery.data?.[0]?.id,
        ...(portal === 'admin' && instructorId ? { instructorId } : {}),
        titleAr,
        titleEn: titleEn || undefined,
        slug: slug.trim().toLowerCase(),
        descriptionAr: descriptionAr || undefined,
        priceAmount,
      }),
    onSuccess: () => {
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تم إنشاء الكورس بنجاح' : 'Course created' });
      setCreateOpen(false);
      setTitleAr('');
      setTitleEn('');
      setSlug('');
      setDescriptionAr('');
      void queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const transitionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'publish' | 'archive' }) =>
      apiPatch(`courses/${id}/${action}`),
    onSuccess: () => {
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تم تحديث حالة الكورس' : 'Course updated' });
      void queryClient.invalidateQueries({ queryKey: ['courses'] });
    },
    onError: (err) => {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    },
  });

  const courses = coursesQuery.data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.courses.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.courses.subtitle}</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          {t.courses.newCourse}
        </Button>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="w-72">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.common.search}
          />
        </div>
        <div className="w-44">
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">{t.common.all}</option>
            <option value="DRAFT">{t.statuses.DRAFT}</option>
            <option value="PUBLISHED">{t.statuses.PUBLISHED}</option>
            <option value="ARCHIVED">{t.statuses.ARCHIVED}</option>
          </Select>
        </div>
      </div>

      {coursesQuery.isLoading ? (
        <LoadingState />
      ) : coursesQuery.isError ? (
        <ErrorState onRetry={() => void coursesQuery.refetch()} />
      ) : courses.length === 0 ? (
        <EmptyState />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => (
            <Card key={course.id} className="flex flex-col justify-between">
              <CardContent className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="indigo">{course.subject.nameAr}</Badge>
                  <StatusBadge status={course.status} />
                </div>

                <div>
                  <h3 className="text-base font-bold text-slate-900">{course.titleAr}</h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {course.instructor.displayNameAr} •{' '}
                    {formatCurrency(course.priceAmount, course.currency, locale)}
                  </p>
                </div>

                {course.descriptionAr && (
                  <p className="line-clamp-2 text-xs text-slate-600">{course.descriptionAr}</p>
                )}

                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <BookOpen className="h-3.5 w-3.5" />
                    {course._count?.sections ?? 0} {locale === 'ar' ? 'أبواب' : 'sections'}
                  </span>
                  <span>
                    • {course._count?.enrollments ?? 0}{' '}
                    {locale === 'ar' ? 'طالب نشط' : 'active students'}
                  </span>
                </div>
              </CardContent>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/50 px-4 py-3 rounded-b-2xl">
                <Link href={`/${portal}/courses/${course.id}`}>
                  <Button size="sm" variant="primary">
                    <FolderKanban className="h-3.5 w-3.5" />
                    {t.courses.manageContent}
                  </Button>
                </Link>
                <div className="flex items-center gap-1.5">
                  {course.status !== 'PUBLISHED' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        transitionMutation.mutate({ id: course.id, action: 'publish' })
                      }
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t.courses.publish}
                    </Button>
                  )}
                  {course.status !== 'ARCHIVED' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        transitionMutation.mutate({ id: course.id, action: 'archive' })
                      }
                    >
                      <Archive className="h-3.5 w-3.5" />
                      {t.courses.archive}
                    </Button>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onOpenChange={setCreateOpen}
        title={t.courses.newCourse}
        maxWidth="max-w-xl"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label>{t.nav.subjects}</Label>
              <Select
                required
                value={subjectId || subjectsQuery.data?.[0]?.id || ''}
                onChange={(e) => setSubjectId(e.target.value)}
              >
                {(subjectsQuery.data ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nameAr}
                  </option>
                ))}
              </Select>
            </div>
            {portal === 'admin' && (
              <div>
                <Label>{t.roles.INSTRUCTOR}</Label>
                <Select
                  required
                  value={instructorId}
                  onChange={(e) => setInstructorId(e.target.value)}
                >
                  <option value="">—</option>
                  {(instructorsQuery.data ?? []).map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.displayNameAr}
                    </option>
                  ))}
                </Select>
              </div>
            )}
          </div>

          <div>
            <Label>{locale === 'ar' ? 'عنوان الكورس (عربي)' : 'Course Title (AR)'}</Label>
            <Input
              required
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder="الكيمياء العضوية للفرقة الثانية"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <Label>{locale === 'ar' ? 'العنوان بالإنجليزية' : 'Title (EN)'}</Label>
              <Input dir="ltr" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} />
            </div>
            <div>
              <Label>Slug</Label>
              <Input
                dir="ltr"
                required
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="organic-chem-2"
              />
            </div>
            <div>
              <Label>{t.approvals.amount} (EGP)</Label>
              <Input
                dir="ltr"
                required
                value={priceAmount}
                onChange={(e) => setPriceAmount(e.target.value)}
              />
            </div>
          </div>

          <div>
            <Label>{locale === 'ar' ? 'وصف الكورس' : 'Description'}</Label>
            <Textarea
              rows={3}
              value={descriptionAr}
              onChange={(e) => setDescriptionAr(e.target.value)}
            />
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
