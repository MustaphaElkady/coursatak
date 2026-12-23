'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiGetPaginated } from '@/lib/api-client';
import { formatDateTime } from '@/lib/formatters';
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
  Modal,
} from '@/components/ui/primitives';

interface AuditLogRow {
  id: string;
  actorId: string | null;
  actorRoles: string[];
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  requestId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: { id: string; fullName: string; phone: string } | null;
}

export function AuditLogsViewer() {
  const { locale, t } = useLocale();
  const [actionFilter, setActionFilter] = useState('');
  const [targetTypeFilter, setTargetTypeFilter] = useState('');
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [selected, setSelected] = useState<AuditLogRow | null>(null);

  const query = useQuery({
    queryKey: ['audit-logs', { actionFilter, targetTypeFilter, cursor }],
    queryFn: () =>
      apiGetPaginated<AuditLogRow>('audit-logs', {
        action: actionFilter.trim() || undefined,
        targetType: targetTypeFilter.trim() || undefined,
        cursor,
        limit: 30,
      }),
  });

  const pagination =
    query.data?.meta?.pagination?.mode === 'cursor' ? query.data.meta.pagination : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.audit.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.audit.subtitle}</p>
      </div>

      <Card>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-12 p-4">
          <div className="sm:col-span-5">
            <Input
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setCursor(undefined);
              }}
              placeholder="مثال: SECURITY_ALERT_PERMANENTLY_BAN"
              dir="ltr"
            />
          </div>
          <div className="sm:col-span-5">
            <Input
              value={targetTypeFilter}
              onChange={(e) => {
                setTargetTypeFilter(e.target.value);
                setCursor(undefined);
              }}
              placeholder="USER / ENROLLMENT / SECURITY_ALERT / COURSE"
              dir="ltr"
            />
          </div>
          <div className="sm:col-span-2">
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                setActionFilter('');
                setTargetTypeFilter('');
                setCursor(undefined);
              }}
            >
              {t.common.resetFilters}
            </Button>
          </div>
        </CardContent>
      </Card>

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
                  <th className="px-4 py-3 text-start font-semibold">{t.audit.timestamp}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.audit.actor}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.audit.action}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.audit.target}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.audit.ip}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {query.data!.data.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                      {formatDateTime(row.createdAt, locale)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <p className="font-semibold text-slate-900">
                        {row.actor?.fullName ?? 'SYSTEM'}
                      </p>
                      <p className="text-[11px] text-slate-400">{row.actorRoles.join(', ')}</p>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone="indigo" className="font-mono text-[11px]">
                        {row.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-700">
                      {row.targetType}
                      {row.targetId ? `:${row.targetId.slice(0, 8)}` : ''}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">
                      {row.ipAddress ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <Button size="sm" variant="ghost" onClick={() => setSelected(row)}>
                        {t.common.viewDetails}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
          {pagination && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3">
              <Button
                size="sm"
                variant="outline"
                disabled={!cursor}
                onClick={() => setCursor(undefined)}
              >
                {locale === 'ar' ? 'العودة للأحدث' : 'Back to latest'}
              </Button>
              {pagination.hasMore && pagination.nextCursor && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setCursor(pagination.nextCursor ?? undefined)}
                >
                  {t.common.loadMore}
                </Button>
              )}
            </div>
          )}
        </Card>
      )}

      <Modal
        open={Boolean(selected)}
        onOpenChange={(open) => !open && setSelected(null)}
        title={selected?.action ?? ''}
        description={selected ? formatDateTime(selected.createdAt, locale) : ''}
      >
        {selected && (
          <pre
            dir="ltr"
            className="overflow-x-auto rounded-xl bg-slate-950 p-4 text-xs text-emerald-300"
          >
            {JSON.stringify(
              {
                id: selected.id,
                actor: selected.actor,
                actorRoles: selected.actorRoles,
                targetType: selected.targetType,
                targetId: selected.targetId,
                ipAddress: selected.ipAddress,
                requestId: selected.requestId,
                metadata: selected.metadata,
              },
              null,
              2,
            )}
          </pre>
        )}
      </Modal>
    </div>
  );
}
