import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/models/drm_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';
import '../../authentication/presentation/auth_controller.dart';
import '../../offline_downloads/presentation/offline_download_controller.dart';

final lessonDetailProvider = FutureProvider.autoDispose.family<LessonDetailModel, String>(
  (ref, lessonId) => ref.watch(learningRepositoryProvider).fetchLessonDetail(lessonId),
);

class LessonDetailScreen extends ConsumerWidget {
  const LessonDetailScreen({super.key, required this.lessonId});

  final String lessonId;

  Future<void> _startOfflineDownload(
    BuildContext context,
    WidgetRef ref,
    LessonDetailModel lesson,
  ) async {
    final s = AppStrings.of(context);
    final studentId = ref.read(authControllerProvider).user?.id ?? '';
    if (studentId.isEmpty) return;

    try {
      await ref.read(offlineDownloadControllerProvider.notifier).startDownload(
            lessonId: lesson.id,
            lessonTitleAr: lesson.titleAr,
            courseId: lesson.courseId,
            studentId: studentId,
          );
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            s.isArabic
                ? 'تم إصدار ترخيص DRM وبدء التحميل المشفر للمحاضرة.'
                : 'Persistent DRM license issued and encrypted download started.',
          ),
        ),
      );
    } on ApiException catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.localizedMessage(isArabic: s.isArabic))),
      );
    } catch (e) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.toString())),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final async = ref.watch(lessonDetailProvider(lessonId));
    final dlState = ref.watch(offlineDownloadControllerProvider);
    final localRec = dlState.recordForLesson(lessonId);

    return Scaffold(
      appBar: AppBar(title: Text(s.sectionsTitle)),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) {
          final msg = err is ApiException
              ? err.localizedMessage(isArabic: s.isArabic)
              : s.emptyState;
          return AsyncErrorView(
            message: msg,
            onRetry: () => ref.invalidate(lessonDetailProvider(lessonId)),
          );
        },
        data: (lesson) {
          final pct = lesson.progress?.completionPercentage ?? 0;
          final isDownloading = localRec != null &&
              (localRec.localState == LocalDownloadState.downloading ||
                  localRec.localState == LocalDownloadState.queued);
          final isPlayableOffline = localRec?.isPlayableOffline ?? false;
          final isBusy = dlState.busyLessonId == lesson.id;

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Protected DRM Video Entry Banner
              InkWell(
                borderRadius: BorderRadius.circular(20),
                onTap: () => context.push('/video/${lesson.id}'),
                child: Container(
                  height: 196,
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [Color(0xFF0F172A), Color(0xFF14433A)],
                      begin: AlignmentDirectional.topStart,
                      end: AlignmentDirectional.bottomEnd,
                    ),
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.play_circle_fill_rounded, color: Colors.white, size: 62),
                      const SizedBox(height: 10),
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 16),
                        child: Text(
                          lesson.titleAr,
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            fontSize: 16,
                          ),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        s.isArabic
                            ? 'تشغيل محمي بـ Widevine / FairPlay DRM وعلامة مائية متحركة'
                            : 'Widevine / FairPlay DRM + Dynamic Watermark Playback',
                        style: TextStyle(color: Colors.white.withValues(alpha: 0.78), fontSize: 12),
                      ),
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 14),

              // Protected Online Playback Button
              FilledButton.icon(
                onPressed: () => context.push('/video/${lesson.id}'),
                icon: const Icon(Icons.lock_open_rounded, size: 18),
                label: Text(s.watchProtected),
              ),
              const SizedBox(height: 10),

              // Encrypted Offline Playback / Download Controls
              if (isPlayableOffline)
                FilledButton.tonalIcon(
                  onPressed: () => context.push('/video/${lesson.id}?mode=offline'),
                  icon: const Icon(Icons.offline_pin_rounded, size: 18),
                  label: Text(
                    s.isArabic ? 'مشاهدة أوفلاين (محمّلة ومشفّرة)' : 'Play Encrypted Offline Copy',
                  ),
                )
              else if (isDownloading)
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          s.isArabic
                              ? 'جاري التحميل المشفر... ${localRec.downloadPercent}%'
                              : 'Encrypted download in progress... ${localRec.downloadPercent}%',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                        ),
                        const SizedBox(height: 8),
                        LinearProgressIndicator(
                          value: localRec.downloadPercent / 100.0,
                          borderRadius: BorderRadius.circular(99),
                        ),
                      ],
                    ),
                  ),
                )
              else
                OutlinedButton.icon(
                  onPressed: lesson.allowOfflineDownload && !isBusy
                      ? () => _startOfflineDownload(context, ref, lesson)
                      : null,
                  icon: isBusy
                      ? const SizedBox(
                          width: 16,
                          height: 16,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.download_for_offline_outlined, size: 18),
                  label: Text(s.downloadOffline),
                ),

              const SizedBox(height: 18),

              // Progress Card
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            s.isArabic ? 'تقدمك في المحاضرة' : 'Lesson Progress',
                            style: const TextStyle(fontWeight: FontWeight.w700),
                          ),
                          Text('$pct%', style: const TextStyle(fontWeight: FontWeight.w800)),
                        ],
                      ),
                      const SizedBox(height: 8),
                      LinearProgressIndicator(
                        value: pct / 100.0,
                        minHeight: 8,
                        borderRadius: BorderRadius.circular(99),
                      ),
                      if (lesson.descriptionAr != null && lesson.descriptionAr!.isNotEmpty) ...[
                        const SizedBox(height: 14),
                        Text(lesson.descriptionAr!, style: const TextStyle(height: 1.6)),
                      ],
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 18),

              // Lesson PDF Notes
              Text(
                s.pdfMaterials,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              if (lesson.materials.isEmpty)
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.picture_as_pdf_outlined),
                    title: Text(
                      s.isArabic
                          ? 'عرض جميع مذكرات الكورس المحمية'
                          : 'Browse all protected course PDFs',
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/courses/${lesson.courseId}/materials'),
                  ),
                )
              else
                ...lesson.materials.map(
                  (m) => Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: Card(
                      child: ListTile(
                        leading: const Icon(Icons.picture_as_pdf_rounded, color: AppTheme.dangerRed),
                        title: Text(m.titleAr, style: const TextStyle(fontWeight: FontWeight.w700)),
                        trailing: const Icon(Icons.open_in_new_rounded, size: 18),
                        onTap: () => context.push('/courses/${lesson.courseId}/materials'),
                      ),
                    ),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}
