'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Film, RefreshCw, ShieldCheck, UploadCloud } from 'lucide-react';
import { apiGet, apiPost, ApiClientError } from '@/lib/api-client';
import { formatDateTime } from '@/lib/formatters';
import type { VideoAssetItem } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  StatusBadge,
  useToast,
} from '@/components/ui/primitives';

export function VideoUploadsManager() {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [title, setTitle] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const [uploading, setUploading] = useState(false);

  const assetsQuery = useQuery<VideoAssetItem[]>({
    queryKey: ['video-assets'],
    queryFn: () => apiGet<VideoAssetItem[]>('video/assets'),
  });

  const syncMutation = useMutation({
    mutationFn: (assetId: string) => apiGet<VideoAssetItem>(`video/assets/${assetId}/status`),
    onSuccess: () => {
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم تحديث حالة المعالجة من مزود DRM' : 'Asset status synced',
      });
      void queryClient.invalidateQueries({ queryKey: ['video-assets'] });
    },
  });

  const handleAuthorizedUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setUploading(true);
    setProgress(20);
    try {
      // 1. Request short-lived upload authorization strictly from backend (no DRM secrets in browser)
      const authRes = await apiPost<{
        asset: VideoAssetItem;
        upload: {
          uploadUrl: string;
          uploadMethod: string;
          uploadHeaders: Record<string, string>;
          expiresAt: string;
        };
      }>('video/assets/upload-authorization', { title: title.trim() });

      setProgress(55);

      // 2. Upload directly to the authorized provider URL when using a live provider endpoint
      const isPlaceholder = authRes.asset.provider === 'PLACEHOLDER';
      if (!isPlaceholder && selectedFile) {
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open(authRes.upload.uploadMethod || 'PUT', authRes.upload.uploadUrl, true);
          Object.entries(authRes.upload.uploadHeaders ?? {}).forEach(([k, v]) =>
            xhr.setRequestHeader(k, v),
          );
          xhr.upload.onprogress = (ev) => {
            if (ev.lengthComputable) {
              setProgress(Math.min(90, Math.round(55 + (ev.loaded / ev.total) * 35)));
            }
          };
          xhr.onload = () =>
            xhr.status >= 200 && xhr.status < 300
              ? resolve()
              : reject(new Error(`Provider upload failed (${xhr.status})`));
          xhr.onerror = () => reject(new Error('Network error uploading video to DRM provider'));
          xhr.send(selectedFile);
        });
      }

      // 3. Notify backend that upload completed so DRM transcoding & asset registration finish
      await apiPost(`video/assets/${authRes.asset.id}/complete-upload`);
      setProgress(100);
      setTitle('');
      setSelectedFile(null);

      pushToast({
        tone: 'success',
        title:
          locale === 'ar'
            ? 'تم تسجيل الفيديو المحمي وتحديث حالته بنجاح'
            : 'Protected video asset authorized and registered',
      });
      void queryClient.invalidateQueries({ queryKey: ['video-assets'] });
    } catch (err: unknown) {
      pushToast({
        tone: 'error',
        title:
          err instanceof ApiClientError
            ? err.localized(locale)
            : err instanceof Error
              ? err.message
              : t.common.errorTitle,
      });
    } finally {
      setUploading(false);
      setTimeout(() => setProgress(0), 1200);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{t.uploads.title}</h1>
        <p className="mt-1 text-sm text-slate-500">{t.uploads.subtitle}</p>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle className="flex items-center gap-2">
              <UploadCloud className="h-5 w-5 text-brand-600" />
              {t.uploads.newVideo}
            </CardTitle>
            <CardDescription>{t.uploads.providerNotice}</CardDescription>
          </div>
          <Badge tone="emerald" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" /> Server-Authorized DRM
          </Badge>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAuthorizedUpload} className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-end">
            <div className="sm:col-span-5">
              <Label>{t.uploads.videoTitle}</Label>
              <Input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="المحاضرة الثانية — تفاعلات البنزين"
              />
            </div>
            <div className="sm:col-span-4">
              <Label>{locale === 'ar' ? 'ملف الفيديو (MP4 / MOV)' : 'Video File (MP4 / MOV)'}</Label>
              <Input
                type="file"
                accept="video/mp4,video/quicktime,video/webm"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="pt-1.5"
              />
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" loading={uploading} className="w-full">
                {t.uploads.startUpload}
              </Button>
            </div>
            {progress > 0 && (
              <div className="sm:col-span-12 space-y-1">
                <div className="flex justify-between text-xs text-slate-500">
                  <span>{locale === 'ar' ? 'تقدم الرفع الآمن' : 'Authorized upload progress'}</span>
                  <span className="tabular-nums font-semibold">{progress}%</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full bg-brand-600 transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}
          </form>
        </CardContent>
      </Card>

      {assetsQuery.isLoading ? (
        <LoadingState />
      ) : assetsQuery.isError ? (
        <ErrorState onRetry={() => void assetsQuery.refetch()} />
      ) : (assetsQuery.data?.length ?? 0) === 0 ? (
        <EmptyState />
      ) : (
        <Card>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/70 text-xs text-slate-500">
                <tr>
                  <th className="px-4 py-3 text-start font-semibold">{t.uploads.videoTitle}</th>
                  <th className="px-4 py-3 text-start font-semibold">DRM Provider</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.status}</th>
                  <th className="px-4 py-3 text-start font-semibold">{t.common.createdAt}</th>
                  <th className="px-4 py-3 text-end font-semibold">{t.common.actions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assetsQuery.data!.map((asset) => (
                  <tr key={asset.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3.5">
                      <p className="inline-flex items-center gap-2 font-semibold text-slate-900">
                        <Film className="h-4 w-4 text-brand-600" />
                        {asset.title}
                      </p>
                      <p className="text-[11px] font-mono text-slate-400" dir="ltr">
                        {asset.providerAssetId}
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge tone="indigo">{asset.provider}</Badge>
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge status={asset.status} />
                    </td>
                    <td className="px-4 py-3.5 text-xs text-slate-500">
                      {formatDateTime(asset.createdAt, locale)}
                    </td>
                    <td className="px-4 py-3.5 text-end">
                      <Button
                        size="sm"
                        variant="outline"
                        loading={syncMutation.isPending}
                        onClick={() => syncMutation.mutate(asset.id)}
                      >
                        {asset.status === 'READY' ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        {t.uploads.syncStatus}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
