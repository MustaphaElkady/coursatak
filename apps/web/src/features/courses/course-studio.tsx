'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Plus,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiPut,
  ApiClientError,
} from '@/lib/api-client';
import { formatBytes } from '@/lib/formatters';
import type { CourseItem, VideoAssetItem } from '@/lib/types';
import { useLocale } from '@/localization/locale-context';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Label,
  LoadingState,
  Modal,
  Select,
  StatusBadge,
  Switch,
  useToast,
} from '@/components/ui/primitives';

interface MaterialRow {
  id: string;
  titleAr: string;
  titleEn: string | null;
  fileKey: string;
  mimeType: string;
  fileSizeBytes: string;
  type: string;
  allowDownload: boolean;
}

export function CourseStudio({
  courseId,
  portal,
}: {
  courseId: string;
  portal: 'admin' | 'instructor';
}) {
  const { locale, t } = useLocale();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const [sectionTitleAr, setSectionTitleAr] = useState('');
  const [lessonModalSectionId, setLessonModalSectionId] = useState<string | null>(null);
  const [lessonTitleAr, setLessonTitleAr] = useState('');
  const [lessonVideoAssetId, setLessonVideoAssetId] = useState('');
  const [lessonDuration, setLessonDuration] = useState('1800');
  const [lessonPublished, setLessonPublished] = useState(true);
  const [lessonOfflineAllowed, setLessonOfflineAllowed] = useState(true);

  const [pdfTitleAr, setPdfTitleAr] = useState('');
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfUploadProgress, setPdfUploadProgress] = useState<number>(0);
  const [pdfUploading, setPdfUploading] = useState(false);

  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbUploading, setThumbUploading] = useState(false);

  const courseQuery = useQuery<CourseItem>({
    queryKey: ['course-detail', courseId],
    queryFn: () => apiGet<CourseItem>(`courses/${courseId}`),
  });

  const materialsQuery = useQuery<MaterialRow[]>({
    queryKey: ['course-materials', courseId],
    queryFn: () => apiGet<MaterialRow[]>(`courses/${courseId}/materials`),
  });

  const videoAssetsQuery = useQuery<VideoAssetItem[]>({
    queryKey: ['video-assets'],
    queryFn: () => apiGet<VideoAssetItem[]>('video/assets'),
  });

  const createSectionMutation = useMutation({
    mutationFn: () => apiPost(`courses/${courseId}/sections`, { titleAr: sectionTitleAr }),
    onSuccess: () => {
      setSectionTitleAr('');
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تمت إضافة الباب' : 'Section added' });
      void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] });
    },
    onError: (err) =>
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      }),
  });

  const reorderSectionsMutation = useMutation({
    mutationFn: (orderedIds: string[]) =>
      apiPatch(`courses/${courseId}/sections/reorder`, { orderedIds }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] }),
  });

  const deleteSectionMutation = useMutation({
    mutationFn: (sectionId: string) => apiDelete(`sections/${sectionId}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] }),
  });

  const createLessonMutation = useMutation({
    mutationFn: () =>
      apiPost(`sections/${lessonModalSectionId}/lessons`, {
        titleAr: lessonTitleAr,
        videoAssetId: lessonVideoAssetId || undefined,
        durationSeconds: Number(lessonDuration) || 0,
        isPublished: lessonPublished,
        allowOfflineDownload: lessonOfflineAllowed,
      }),
    onSuccess: () => {
      setLessonModalSectionId(null);
      setLessonTitleAr('');
      setLessonVideoAssetId('');
      pushToast({ tone: 'success', title: locale === 'ar' ? 'تمت إضافة المحاضرة' : 'Lesson added' });
      void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] });
    },
    onError: (err) =>
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      }),
  });

  const reorderLessonsMutation = useMutation({
    mutationFn: ({ sectionId, orderedIds }: { sectionId: string; orderedIds: string[] }) =>
      apiPatch(`sections/${sectionId}/lessons/reorder`, { orderedIds }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] }),
  });

  const deleteLessonMutation = useMutation({
    mutationFn: (lessonId: string) => apiDelete(`lessons/${lessonId}`),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] }),
  });

  const deleteMaterialMutation = useMutation({
    mutationFn: (materialId: string) => apiDelete(`documents/${materialId}`),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ['course-materials', courseId] }),
  });

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pdfFile || !pdfTitleAr.trim()) return;
    if (pdfFile.type !== 'application/pdf') {
      pushToast({
        tone: 'error',
        title: locale === 'ar' ? 'يُسمح فقط بملفات PDF' : 'Only PDF files are allowed',
      });
      return;
    }
    if (pdfFile.size > 50 * 1024 * 1024) {
      pushToast({
        tone: 'error',
        title: locale === 'ar' ? 'الحد الأقصى لحجم الملف 50 ميجابايت' : 'Max PDF size is 50 MB',
      });
      return;
    }

    setPdfUploading(true);
    setPdfUploadProgress(15);
    try {
      const presigned = await apiPost<{
        objectKey: string;
        uploadUrl: string;
        headers: Record<string, string>;
      }>(`courses/${courseId}/materials/upload-url`, {
        fileName: pdfFile.name,
        contentType: pdfFile.type,
      });

      setPdfUploadProgress(45);
      // Direct upload to authorized pre-signed object storage URL (never exposes storage keys)
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PUT', presigned.uploadUrl, true);
        Object.entries(presigned.headers ?? {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable) {
            setPdfUploadProgress(Math.min(90, Math.round(45 + (ev.loaded / ev.total) * 45)));
          }
        };
        xhr.onload = () =>
          xhr.status >= 200 && xhr.status < 300
            ? resolve()
            : reject(new Error(`Storage upload failed (${xhr.status})`));
        xhr.onerror = () => reject(new Error('Object storage unreachable from browser'));
        xhr.send(pdfFile);
      });

      await apiPost(`courses/${courseId}/materials`, {
        titleAr: pdfTitleAr.trim(),
        fileKey: presigned.objectKey,
        mimeType: pdfFile.type,
        fileSizeBytes: pdfFile.size,
        type: 'PDF_NOTES',
        allowDownload: true,
      });

      setPdfUploadProgress(100);
      setPdfTitleAr('');
      setPdfFile(null);
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم رفع وتسجيل مذكرة PDF بنجاح' : 'PDF material uploaded & registered',
      });
      void queryClient.invalidateQueries({ queryKey: ['course-materials', courseId] });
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
      setPdfUploading(false);
      setTimeout(() => setPdfUploadProgress(0), 1200);
    }
  };

  const handleOpenSignedPdf = async (materialId: string) => {
    try {
      const res = await apiGet<{ accessUrl: string }>(`documents/${materialId}/access-url`);
      window.open(res.accessUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      pushToast({
        tone: 'error',
        title: err instanceof ApiClientError ? err.localized(locale) : t.common.errorTitle,
      });
    }
  };

  const handleUploadThumbnail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thumbFile) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(thumbFile.type)) {
      pushToast({
        tone: 'error',
        title: locale === 'ar' ? 'يُسمح فقط بصور JPG/PNG/WebP' : 'Allowed types: JPG, PNG, WebP',
      });
      return;
    }

    setThumbUploading(true);
    try {
      const presigned = await apiPost<{
        objectKey: string;
        uploadUrl: string;
        headers: Record<string, string>;
      }>(`courses/${courseId}/thumbnail/upload-url`, {
        fileName: thumbFile.name,
        contentType: thumbFile.type,
      });

      const uploadRes = await fetch(presigned.uploadUrl, {
        method: 'PUT',
        headers: presigned.headers,
        body: thumbFile,
      });
      if (!uploadRes.ok) {
        throw new Error(`Thumbnail upload failed (${uploadRes.status})`);
      }

      await apiPut(`courses/${courseId}/thumbnail`, {
        storageKey: presigned.objectKey,
        mimeType: thumbFile.type,
      });
      setThumbFile(null);
      pushToast({
        tone: 'success',
        title: locale === 'ar' ? 'تم تحديث صورة الغلاف بنجاح' : 'Course thumbnail updated',
      });
      void queryClient.invalidateQueries({ queryKey: ['course-detail', courseId] });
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
      setThumbUploading(false);
    }
  };

  if (courseQuery.isLoading) return <LoadingState />;
  if (courseQuery.isError) return <ErrorState onRetry={() => void courseQuery.refetch()} />;

  const course = courseQuery.data!;
  const sections = course.sections ?? [];
  const videoAssets = videoAssetsQuery.data ?? [];

  const moveItem = <T extends { id: string }>(list: T[], index: number, delta: -1 | 1): string[] => {
    const next = [...list];
    const target = index + delta;
    if (target < 0 || target >= next.length) return next.map((x) => x.id);
    [next[index], next[target]] = [next[target], next[index]];
    return next.map((x) => x.id);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link
          href={`/${portal}/courses`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
        >
          <ArrowRight className="h-3.5 w-3.5 ltr:rotate-180" />
          {t.courses.title}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-slate-900">{course.titleAr}</h1>
          <StatusBadge status={course.status} />
          <Badge tone="indigo">{course.subject.nameAr}</Badge>
        </div>
        <p className="text-xs text-slate-500">{course.instructor.displayNameAr}</p>
      </div>

      <Tabs.Root defaultValue="curriculum" className="space-y-4">
        <Tabs.List className="inline-flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5">
          <Tabs.Trigger
            value="curriculum"
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-brand-600 data-[state=active]:text-white"
          >
            {t.courses.sectionsAndLessons}
          </Tabs.Trigger>
          <Tabs.Trigger
            value="materials"
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-brand-600 data-[state=active]:text-white"
          >
            {t.courses.materialsTab} ({materialsQuery.data?.length ?? 0})
          </Tabs.Trigger>
          <Tabs.Trigger
            value="thumbnail"
            className="rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 data-[state=active]:bg-brand-600 data-[state=active]:text-white"
          >
            {t.courses.thumbnailTab}
          </Tabs.Trigger>
        </Tabs.List>

        {/* Tab 1: Sections & Lessons with Ordering */}
        <Tabs.Content value="curriculum" className="space-y-4">
          <Card>
            <CardContent className="p-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (sectionTitleAr.trim()) createSectionMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="flex-1 min-w-[220px]">
                  <Label>{t.courses.addSection}</Label>
                  <Input
                    value={sectionTitleAr}
                    onChange={(e) => setSectionTitleAr(e.target.value)}
                    placeholder="مثال: الباب الأول — الكيمياء العضوية"
                    required
                  />
                </div>
                <Button type="submit" loading={createSectionMutation.isPending}>
                  <Plus className="h-4 w-4" />
                  {t.courses.addSection}
                </Button>
              </form>
            </CardContent>
          </Card>

          {sections.length === 0 ? (
            <EmptyState />
          ) : (
            <div className="space-y-4">
              {sections.map((section, sIdx) => (
                <Card key={section.id}>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      <Badge tone="slate" className="tabular-nums">
                        {sIdx + 1}
                      </Badge>
                      <CardTitle>{section.titleAr}</CardTitle>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={sIdx === 0}
                        aria-label={t.courses.moveUp}
                        onClick={() =>
                          reorderSectionsMutation.mutate(moveItem(sections, sIdx, -1))
                        }
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={sIdx === sections.length - 1}
                        aria-label={t.courses.moveDown}
                        onClick={() =>
                          reorderSectionsMutation.mutate(moveItem(sections, sIdx, 1))
                        }
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setLessonModalSectionId(section.id)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {t.courses.addLesson}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50"
                        onClick={() => deleteSectionMutation.mutate(section.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0">
                    {section.lessons.length === 0 ? (
                      <p className="p-5 text-xs text-slate-400">{t.common.noData}</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {section.lessons.map((lesson, lIdx) => (
                          <div
                            key={lesson.id}
                            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/70"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="text-xs font-bold tabular-nums text-slate-400">
                                {lIdx + 1}.
                              </span>
                              <div className="min-w-0">
                                <p className="font-semibold text-sm text-slate-900">
                                  {lesson.titleAr}
                                </p>
                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                                  <Badge tone={lesson.isPublished ? 'emerald' : 'slate'}>
                                    {lesson.isPublished ? t.statuses.PUBLISHED : t.statuses.DRAFT}
                                  </Badge>
                                  {lesson.videoAssetId ? (
                                    <Badge tone="indigo" className="gap-1">
                                      <Film className="h-3 w-3" /> DRM Video Linked
                                    </Badge>
                                  ) : (
                                    <Badge tone="amber">
                                      {locale === 'ar' ? 'بدون فيديو' : 'No video'}
                                    </Badge>
                                  )}
                                  {lesson.allowOfflineDownload && (
                                    <Badge tone="sky">{t.courses.offlineAllowed}</Badge>
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={lIdx === 0}
                                onClick={() =>
                                  reorderLessonsMutation.mutate({
                                    sectionId: section.id,
                                    orderedIds: moveItem(section.lessons, lIdx, -1),
                                  })
                                }
                              >
                                <ArrowUp className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={lIdx === section.lessons.length - 1}
                                onClick={() =>
                                  reorderLessonsMutation.mutate({
                                    sectionId: section.id,
                                    orderedIds: moveItem(section.lessons, lIdx, 1),
                                  })
                                }
                              >
                                <ArrowDown className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="text-rose-600 hover:bg-rose-50"
                                onClick={() => deleteLessonMutation.mutate(lesson.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </Tabs.Content>

        {/* Tab 2: Secure PDF Materials */}
        <Tabs.Content value="materials" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UploadCloud className="h-5 w-5 text-brand-600" />
                {t.courses.uploadPdf}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleUploadPdf} className="grid grid-cols-1 gap-4 sm:grid-cols-12 items-end">
                <div className="sm:col-span-5">
                  <Label>{locale === 'ar' ? 'عنوان المذكرة' : 'Document Title'}</Label>
                  <Input
                    required
                    value={pdfTitleAr}
                    onChange={(e) => setPdfTitleAr(e.target.value)}
                    placeholder="ملخص محاضرة الهيدروكربونات PDF"
                  />
                </div>
                <div className="sm:col-span-5">
                  <Label>PDF (Max 50MB)</Label>
                  <Input
                    type="file"
                    accept="application/pdf"
                    required
                    onChange={(e) => setPdfFile(e.target.files?.[0] ?? null)}
                    className="pt-1.5"
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" loading={pdfUploading} className="w-full">
                    {t.courses.uploadPdf}
                  </Button>
                </div>
                {pdfUploadProgress > 0 && (
                  <div className="sm:col-span-12">
                    <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full bg-brand-600 transition-all"
                        style={{ width: `${pdfUploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>

          {(materialsQuery.data?.length ?? 0) === 0 ? (
            <EmptyState />
          ) : (
            <Card>
              <CardContent className="p-0 divide-y divide-slate-100">
                {materialsQuery.data!.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5"
                  >
                    <div className="flex items-center gap-3">
                      <FileText className="h-5 w-5 text-rose-600 shrink-0" />
                      <div>
                        <p className="font-semibold text-sm text-slate-900">{m.titleAr}</p>
                        <p className="text-xs text-slate-500">
                          {formatBytes(m.fileSizeBytes, locale)} • {m.mimeType}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void handleOpenSignedPdf(m.id)}
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        {t.courses.openSignedPdf}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-rose-600 hover:bg-rose-50"
                        onClick={() => deleteMaterialMutation.mutate(m.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </Tabs.Content>

        {/* Tab 3: Course Thumbnail */}
        <Tabs.Content value="thumbnail">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ImageIcon className="h-5 w-5 text-brand-600" />
                {t.courses.uploadThumbnail}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {course.thumbnail && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-900">
                  {locale === 'ar' ? 'مفتاح التخزين الحالي:' : 'Current storage key:'}{' '}
                  <span className="font-mono" dir="ltr">
                    {course.thumbnail.storageKey}
                  </span>
                </div>
              )}
              <form onSubmit={handleUploadThumbnail} className="flex flex-wrap items-end gap-3">
                <div className="w-72">
                  <Label>JPG / PNG / WebP (Max 5MB)</Label>
                  <Input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    required
                    onChange={(e) => setThumbFile(e.target.files?.[0] ?? null)}
                    className="pt-1.5"
                  />
                </div>
                <Button type="submit" loading={thumbUploading}>
                  {t.courses.uploadThumbnail}
                </Button>
              </form>
            </CardContent>
          </Card>
        </Tabs.Content>
      </Tabs.Root>

      {/* Add Lesson Modal */}
      <Modal
        open={Boolean(lessonModalSectionId)}
        onOpenChange={(open) => !open && setLessonModalSectionId(null)}
        title={t.courses.addLesson}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createLessonMutation.mutate();
          }}
          className="space-y-4"
        >
          <div>
            <Label>{locale === 'ar' ? 'عنوان المحاضرة' : 'Lesson Title'}</Label>
            <Input
              required
              value={lessonTitleAr}
              onChange={(e) => setLessonTitleAr(e.target.value)}
              placeholder="المحاضرة الأولى: الألكانات"
            />
          </div>
          <div>
            <Label>{t.courses.attachVideo}</Label>
            <Select
              value={lessonVideoAssetId}
              onChange={(e) => setLessonVideoAssetId(e.target.value)}
            >
              <option value="">—</option>
              {videoAssets.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title} ({v.status})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label>{locale === 'ar' ? 'المدة بالثواني' : 'Duration (seconds)'}</Label>
            <Input
              type="number"
              min={0}
              value={lessonDuration}
              onChange={(e) => setLessonDuration(e.target.value)}
            />
          </div>
          <div className="flex items-center justify-between">
            <Label className="mb-0">{t.statuses.PUBLISHED}</Label>
            <Switch checked={lessonPublished} onCheckedChange={setLessonPublished} />
          </div>
          <div className="flex items-center justify-between">
            <Label className="mb-0">{t.courses.offlineAllowed}</Label>
            <Switch checked={lessonOfflineAllowed} onCheckedChange={setLessonOfflineAllowed} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setLessonModalSectionId(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" loading={createLessonMutation.isPending}>
              {t.courses.addLesson}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
