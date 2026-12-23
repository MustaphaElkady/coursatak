'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Film,
  GraduationCap,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { apiGet, ApiClientError } from '@/lib/api-client';
import { formatDateTime, formatNumber, formatShortDate } from '@/lib/formatters';
import type { AdminOverviewData } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  LoadingState,
  StatusBadge,
} from '@/components/ui/primitives';
import { cn } from '@/components/ui/cn';

export function AdminOverview() {
  const { locale, t } = useLocale();

  const query = useQuery<AdminOverviewData>({
    queryKey: ['admin-overview'],
    queryFn: () => apiGet<AdminOverviewData>('admin/overview'),
  });

  if (query.isLoading) return <LoadingState />;
  if (query.isError) {
    const msg =
      query.error instanceof ApiClientError ? query.error.localized(locale) : undefined;
    return <ErrorState message={msg} onRetry={() => void query.refetch()} />;
  }

  const data = query.data!;
  const { kpis } = data;
  const maxTrend = Math.max(1, ...data.enrollmentTrends.map((d) => d.total));

  const kpiCards = [
    {
      label: t.dashboard.totalStudents,
      value: formatNumber(kpis.totalStudents, locale),
      icon: GraduationCap,
      accent: 'bg-brand-50 text-brand-700',
    },
    {
      label: t.dashboard.pendingStudents,
      value: formatNumber(kpis.pendingStudents, locale),
      icon: Clock,
      accent: kpis.pendingStudents > 0 ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600',
      href: '/admin/approvals',
    },
    {
      label: t.dashboard.activeEnrollments,
      value: formatNumber(kpis.activeEnrollments, locale),
      icon: CheckCircle2,
      accent: 'bg-emerald-50 text-emerald-700',
      href: '/admin/enrollments',
    },
    {
      label: t.dashboard.activeInstructors,
      value: formatNumber(kpis.activeInstructors, locale),
      icon: Users,
      accent: 'bg-indigo-50 text-indigo-700',
      href: '/admin/instructors',
    },
    {
      label: t.dashboard.totalCourses,
      value: formatNumber(kpis.totalCourses, locale),
      icon: BookOpen,
      accent: 'bg-sky-50 text-sky-700',
      href: '/admin/courses',
    },
    {
      label: t.dashboard.videoLibrary,
      value: formatNumber(kpis.totalVideoAssets, locale),
      sub: t.dashboard.readyVideosSub
        .replace('{ready}', formatNumber(kpis.readyVideoAssets, locale))
        .replace('{total}', formatNumber(kpis.totalVideoAssets, locale)),
      icon: Film,
      accent: 'bg-violet-50 text-violet-700',
    },
    {
      label: t.dashboard.openAlerts,
      value: formatNumber(kpis.openSecurityAlerts, locale),
      icon: ShieldAlert,
      accent: kpis.openSecurityAlerts > 0 ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-600',
      href: '/admin/security-alerts',
      highlightDanger: kpis.openSecurityAlerts > 0,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.dashboard.title}</h1>
          <p className="mt-1 text-sm text-slate-500">{t.dashboard.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/admin/approvals">
            <Button variant="outline">{t.dashboard.goToApprovals}</Button>
          </Link>
          <Link href="/admin/security-alerts">
            <Button variant={kpis.openSecurityAlerts > 0 ? 'danger' : 'primary'}>
              <ShieldAlert className="h-4 w-4" />
              {t.dashboard.goToSecurity}
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          const body = (
            <Card
              className={cn(
                'transition-shadow hover:shadow-elevated',
                card.highlightDanger && 'border-rose-300 bg-rose-50/30',
              )}
            >
              <CardContent className="flex items-start justify-between gap-3 p-5">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-slate-500">{card.label}</p>
                  <p className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
                    {card.value}
                  </p>
                  {card.sub && <p className="mt-1 text-xs text-slate-500">{card.sub}</p>}
                </div>
                <div className={cn('rounded-xl p-2.5', card.accent)}>
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          );
          return card.href ? (
            <Link key={card.label} href={card.href} className="block">
              {body}
            </Link>
          ) : (
            <div key={card.label}>{body}</div>
          );
        })}
      </div>

      {/* Enrollment Trends RTL Chart */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>{t.dashboard.enrollmentTrendsTitle}</CardTitle>
            <CardDescription>{t.dashboard.enrollmentTrendsSubtitle}</CardDescription>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-600" />
              {locale === 'ar' ? 'نشط' : 'Active'}
            </span>
            <span className="flex items-center gap-1.5 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-full bg-brand-200" />
              {locale === 'ar' ? 'الإجمالي' : 'Total'}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 sm:grid-cols-14 gap-2 items-end h-44 pt-4">
            {data.enrollmentTrends.map((point) => {
              const totalHeight = Math.max(6, Math.round((point.total / maxTrend) * 100));
              const activeHeight = Math.round((point.active / maxTrend) * 100);
              return (
                <div
                  key={point.date}
                  className="flex flex-col items-center gap-1.5 h-full justify-end group"
                  title={`${point.date}: ${point.active}/${point.total}`}
                >
                  <span className="text-[10px] font-semibold tabular-nums text-slate-500 opacity-70 group-hover:opacity-100">
                    {point.total > 0 ? formatNumber(point.total, locale) : ''}
                  </span>
                  <div className="relative flex w-full max-w-[26px] items-end rounded-t-lg bg-brand-100/80 overflow-hidden h-32">
                    <div
                      className="w-full rounded-t-lg bg-brand-200 transition-all"
                      style={{ height: `${totalHeight}%` }}
                    />
                    <div
                      className="absolute bottom-0 inset-x-0 rounded-t-lg bg-brand-600 transition-all"
                      style={{ height: `${activeHeight}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-slate-400 truncate max-w-full">
                    {formatShortDate(point.date, locale)}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Recent Registrations + Security Incidents */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t.dashboard.recentRegistrations}</CardTitle>
            <Link href="/admin/students" className="text-xs font-semibold text-brand-700 hover:underline">
              {t.common.viewDetails}
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {data.recentRegistrations.length === 0 ? (
              <div className="p-5">
                <EmptyState />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.university}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentRegistrations.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <Link
                            href={`/admin/students/${s.id}`}
                            className="font-semibold text-slate-900 hover:text-brand-700"
                          >
                            {s.fullName}
                          </Link>
                          <p className="text-xs text-slate-500 tabular-nums" dir="ltr">
                            {s.phone} {s.studentProfile ? `• ${s.studentProfile.studentCode}` : ''}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {s.studentProfile?.university ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={s.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                          {formatDateTime(s.createdAt, locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.dashboard.recentSecurityIncidents}</CardTitle>
            <Link
              href="/admin/security-alerts"
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              {t.dashboard.goToSecurity}
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            {data.recentSecurityIncidents.length === 0 ? (
              <div className="p-5">
                <EmptyState />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-start text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                    <tr>
                      <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.eventClassification}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.security.riskScore}</th>
                      <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.recentSecurityIncidents.map((inc) => (
                      <tr key={inc.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{inc.student.fullName}</p>
                          <p className="text-xs text-slate-500" dir="ltr">
                            {inc.deviceModel ?? '—'} • {inc.ipAddress}
                          </p>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={inc.eventType} />
                        </td>
                        <td className="px-4 py-3 font-bold tabular-nums text-slate-800">
                          {inc.riskScore}/100
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={inc.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
