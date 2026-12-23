'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, CheckCircle2, Film, Layers, UploadCloud, Users } from 'lucide-react';
import { apiGet, ApiClientError } from '@/lib/api-client';
import { formatNumber } from '@/lib/formatters';
import type { InstructorOverviewData } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from '@/components/ui/primitives';

export function InstructorOverview() {
  const { locale, t } = useLocale();

  const query = useQuery<InstructorOverviewData>({
    queryKey: ['instructor-overview'],
    queryFn: () => apiGet<InstructorOverviewData>('instructors/me/overview'),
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

  const data = query.data!;
  const stats = [
    {
      label: t.nav.myCourses,
      value: formatNumber(data.coursesCount, locale),
      sub: `${formatNumber(data.publishedCoursesCount, locale)} ${t.statuses.PUBLISHED}`,
      icon: BookOpen,
    },
    {
      label: t.dashboard.activeEnrollments,
      value: formatNumber(data.activeEnrollmentsCount, locale),
      icon: Users,
    },
    {
      label: t.dashboard.videoLibrary,
      value: formatNumber(data.videoAssetsCount, locale),
      icon: Film,
    },
    {
      label: locale === 'ar' ? 'إجمالي المحاضرات' : 'Total Lessons',
      value: formatNumber(data.totalLessonsCount, locale),
      sub: `${formatNumber(data.completedLessonsCount, locale)} ${locale === 'ar' ? 'إتمام من الطلاب' : 'student completions'}`,
      icon: Layers,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.brand.instructorPortal}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {locale === 'ar'
              ? 'إدارة كورساتك ومحاضراتك وملفاتك المحمية بخصوصية كاملة عن باقي المحاضرين'
              : 'Manage your own courses, DRM lectures, materials, and student engagement'}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/instructor/uploads">
            <Button variant="outline">
              <UploadCloud className="h-4 w-4" />
              {t.nav.videoLibrary}
            </Button>
          </Link>
          <Link href="/instructor/courses">
            <Button>{t.nav.myCourses}</Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => {
          const Icon = s.icon;
          return (
            <Card key={s.label}>
              <CardContent className="flex items-start justify-between p-5">
                <div>
                  <p className="text-xs font-medium text-slate-500">{s.label}</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">{s.value}</p>
                  {s.sub && <p className="mt-1 text-xs text-slate-500">{s.sub}</p>}
                </div>
                <div className="rounded-xl bg-brand-50 p-2.5 text-brand-700">
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {locale === 'ar' ? 'تفاعل الطلاب حسب الكورس' : 'Course Engagement Overview'}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 overflow-x-auto">
          {data.courseEngagement.length === 0 ? (
            <div className="p-6">
              <EmptyState />
            </div>
          ) : (
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.nav.courses}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {locale === 'ar' ? 'الأبواب' : 'Sections'}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {locale === 'ar' ? 'المذكرات' : 'Materials'}
                  </th>
                  <th className="px-4 py-3 text-start font-semibold">
                    {t.dashboard.activeEnrollments}
                  </th>
                  <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.courseEngagement.map((c) => (
                  <tr key={c.courseId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3.5 font-semibold text-slate-900">{c.titleAr}</td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3.5 tabular-nums">{c.sectionsCount}</td>
                    <td className="px-4 py-3.5 tabular-nums">{c.materialsCount}</td>
                    <td className="px-4 py-3.5 font-semibold tabular-nums text-emerald-700">
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {c.activeEnrollmentsCount}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-end">
                      <Link href={`/instructor/courses/${c.courseId}`}>
                        <Button size="sm" variant="outline">
                          {t.courses.manageContent}
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
