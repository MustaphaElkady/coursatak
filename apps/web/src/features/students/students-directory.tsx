'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Search, ShieldAlert, Smartphone } from 'lucide-react';
import { apiGetPaginated, ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/formatters';
import type { StudentListItem } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Select,
  StatusBadge,
} from '@/components/ui/primitives';

export function StudentsDirectory() {
  const { locale, t } = useLocale();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['students', { search, status, page }],
    queryFn: () =>
      apiGetPaginated<StudentListItem>('students', {
        search: search.trim() || undefined,
        status: status || undefined,
        page,
        limit: 20,
      }),
  });

  const pagination =
    query.data?.meta?.pagination?.mode === 'page' ? query.data.meta.pagination : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.students.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.students.subtitle}</p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-12 p-4">
          <div className="relative sm:col-span-7">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder={t.students.searchPlaceholder}
              className="ps-9"
            />
          </div>
          <div className="sm:col-span-3">
            <Select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setPage(1);
              }}
              aria-label={t.common.status}
            >
              <option value="">{t.common.all}</option>
              <option value="PENDING">{t.statuses.PENDING}</option>
              <option value="ACTIVE">{t.statuses.ACTIVE}</option>
              <option value="SUSPENDED">{t.statuses.SUSPENDED}</option>
              <option value="BANNED">{t.statuses.BANNED}</option>
              <option value="REJECTED">{t.statuses.REJECTED}</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setSearch('');
                setStatus('');
                setPage(1);
              }}
            >
              {t.common.resetFilters}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Directory Table */}
      {query.isLoading ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState
          message={query.error instanceof ApiClientError ? query.error.localized(locale) : undefined}
          onRetry={() => void query.refetch()}
        />
      ) : (query.data?.data.length ?? 0) === 0 ? (
        <EmptyState />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.studentCode}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.fullName}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.university}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.boundDevice}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.students.activeCourses}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data!.data.map((st) => {
                  const activeDevice = st.deviceBindings[0];
                  return (
                    <tr key={st.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3.5 font-mono text-xs font-semibold text-brand-700">
                        {st.studentProfile?.studentCode ?? '—'}
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-semibold text-slate-900">{st.fullName}</p>
                        <p className="text-xs text-slate-500 tabular-nums" dir="ltr">
                          {st.phone}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-xs text-slate-600">
                        <p>{st.studentProfile?.university ?? '—'}</p>
                        <p className="text-slate-400">{st.studentProfile?.academicYear ?? ''}</p>
                      </td>
                      <td className="px-4 py-3.5 text-xs">
                        {activeDevice ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <Smartphone className="h-3.5 w-3.5 text-brand-600" />
                            {activeDevice.deviceModel} ({activeDevice.platform})
                          </span>
                        ) : (
                          <span className="text-slate-400">{t.students.noDevice}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2">
                          <Badge tone="sky" className="tabular-nums">
                            {st._count.enrollments}
                          </Badge>
                          {st._count.securityAlerts > 0 && (
                            <Badge tone="rose" className="gap-1 tabular-nums">
                              <ShieldAlert className="h-3 w-3" />
                              {st._count.securityAlerts}
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusBadge status={st.status} />
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {formatDateTime(st.createdAt, locale)}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 text-end">
                        <Link href={`/admin/students/${st.id}`}>
                          <Button size="sm" variant="outline">
                            {t.common.viewDetails}
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>

          {pagination && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
              <span>{t.common.totalRecords.replace('{total}', String(pagination.total))}</span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t.common.previous}
                </Button>
                <span className="px-2 tabular-nums">
                  {t.common.pageOf
                    .replace('{page}', String(pagination.page))
                    .replace('{totalPages}', String(pagination.totalPages))}
                </span>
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
    </div>
  );
}
