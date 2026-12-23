import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/drm_models.dart';
import '../../../shared/widgets/common_widgets.dart';
import '../../authentication/presentation/auth_controller.dart';
import 'offline_download_controller.dart';

class OfflineDownloadsScreen extends ConsumerWidget {
  const OfflineDownloadsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final dlState = ref.watch(offlineDownloadControllerProvider);
    final auth = ref.watch(authControllerProvider);
    final studentId = auth.user?.id ?? '';

    return Scaffold(
      appBar: AppBar(
        title: Text(s.offlineShortcut),
        actions: [
          IconButton(
            tooltip: s.isArabic ? 'مزامنة التراخيص' : 'Sync Licenses',
            onPressed: dlState.isSyncing || studentId.isEmpty
                ? null
                : () async {
                    final purged = await ref
                        .read(offlineDownloadControllerProvider.notifier)
                        .syncOnReconnect(currentStudentId: studentId);
                    if (!context.mounted) return;
                    ScaffoldMessenger.of(context).showSnackBar(
                      SnackBar(
                        content: Text(
                          s.isArabic
                              ? (purged > 0
                                  ? 'تمت المزامنة وحذف $purged ترخيص ملغي أو منتهي الصلاحية.'
                                  : 'تمت مزامنة جميع التراخيص الأوفلاين بنجاح.')
                              : (purged > 0
                                  ? 'Synced and removed $purged revoked/expired download(s).'
                                  : 'All offline licenses synced successfully.'),
                        ),
                      ),
                    );
                  },
            icon: dlState.isSyncing
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : const Icon(Icons.sync_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          if (studentId.isNotEmpty) {
            await ref
                .read(offlineDownloadControllerProvider.notifier)
                .syncOnReconnect(currentStudentId: studentId);
          }
        },
        child: !dlState.isLoaded
            ? const Center(child: CircularProgressIndicator())
            : dlState.records.isEmpty
                ? ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(24),
                    children: [
                      const SizedBox(height: 60),
                      EmptyPlaceholderView(
                        icon: Icons.download_for_offline_outlined,
                        title: s.isArabic
                            ? 'لا توجد محاضرات محملة حالياً'
                            : 'No encrypted offline downloads yet',
                        subtitle: s.isArabic
                            ? 'افتح أي محاضرة داخل كورساتك المفعّلة واضغط "تحميل للمشاهدة أوفلاين" لحفظها مشفرة بترخيص DRM مرتبط بجهازك.'
                            : 'Open any enrolled lecture and tap "Download for Offline" to store DRM-encrypted media bound to this device.',
                      ),
                    ],
                  )
                : ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: dlState.records.length + 1,
                    separatorBuilder: (_, __) => const SizedBox(height: 12),
                    itemBuilder: (context, idx) {
                      if (idx == 0) {
                        return Container(
                          padding: const EdgeInsets.all(14),
                          decoration: BoxDecoration(
                            color: AppTheme.brandPrimary.withValues(alpha: 0.08),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: AppTheme.brandPrimary.withValues(alpha: 0.2),
                            ),
                          ),
                          child: Row(
                            children: [
                              const Icon(Icons.security_rounded, color: AppTheme.brandPrimary),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  s.isArabic
                                      ? 'جميع الملفات المحملة مشفرة بـ DRM ومرتبطة بهذا الجهاز فقط. يلزم الاتصال بالإنترنت عند انتهاء مدة الترخيص لتجديده.'
                                      : 'Downloaded videos are DRM-encrypted and bound to this device only. Internet is required to renew expired licenses.',
                                  style: const TextStyle(fontSize: 12.5, height: 1.5),
                                ),
                              ),
                            ],
                          ),
                        );
                      }

                      final rec = dlState.records[idx - 1];
                      final isBusy = dlState.busyLessonId == rec.lessonId;
                      final expired = rec.isExpired;
                      final remainingDays = rec.expiresAt.difference(DateTime.now()).inDays;

                      return Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Icon(
                                    rec.isPlayableOffline
                                        ? Icons.offline_pin_rounded
                                        : Icons.downloading_rounded,
                                    color: rec.isPlayableOffline
                                        ? AppTheme.brandPrimary
                                        : Colors.amber.shade700,
                                  ),
                                  const SizedBox(width: 10),
                                  Expanded(
                                    child: Text(
                                      rec.lessonTitleAr,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 15,
                                      ),
                                    ),
                                  ),
                                  StatusPill(status: expired ? 'EXPIRED' : rec.status),
                                ],
                              ),
                              const SizedBox(height: 8),
                              if (rec.localState == LocalDownloadState.downloading ||
                                  rec.localState == LocalDownloadState.queued) ...[
                                LinearProgressIndicator(
                                  value: rec.downloadPercent / 100.0,
                                  minHeight: 7,
                                  borderRadius: BorderRadius.circular(99),
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  s.isArabic
                                      ? 'جاري التحميل المشفر: ${rec.downloadPercent}%'
                                      : 'Encrypted download: ${rec.downloadPercent}%',
                                  style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                ),
                              ] else ...[
                                Text(
                                  expired
                                      ? (s.isArabic
                                          ? 'انتهت صلاحية الترخيص — اضغط تجديد عند توفر الإنترنت'
                                          : 'License expired — tap Renew when online')
                                      : (s.isArabic
                                          ? 'ينتهي الترخيص خلال ${remainingDays.clamp(0, 365)} يوم (${rec.expiresAt.toLocal().toString().substring(0, 16)})'
                                          : 'Expires in ${remainingDays.clamp(0, 365)}d (${rec.expiresAt.toLocal().toString().substring(0, 16)})'),
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: expired ? AppTheme.dangerRed : Colors.grey.shade600,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 12),
                              Row(
                                children: [
                                  if (rec.isPlayableOffline)
                                    Expanded(
                                      child: FilledButton.icon(
                                        onPressed: () =>
                                            context.push('/video/${rec.lessonId}?mode=offline'),
                                        icon: const Icon(Icons.play_arrow_rounded, size: 18),
                                        label: Text(
                                          s.isArabic ? 'تشغيل أوفلاين' : 'Play Offline',
                                        ),
                                      ),
                                    )
                                  else
                                    Expanded(
                                      child: OutlinedButton.icon(
                                        onPressed: isBusy
                                            ? null
                                            : () async {
                                                try {
                                                  await ref
                                                      .read(offlineDownloadControllerProvider
                                                          .notifier)
                                                      .renewLicense(rec.licenseId);
                                                } on ApiException catch (e) {
                                                  if (!context.mounted) return;
                                                  ScaffoldMessenger.of(context).showSnackBar(
                                                    SnackBar(
                                                      content: Text(
                                                        e.localizedMessage(isArabic: s.isArabic),
                                                      ),
                                                    ),
                                                  );
                                                }
                                              },
                                        icon: const Icon(Icons.autorenew_rounded, size: 18),
                                        label: Text(
                                          s.isArabic ? 'تجديد الترخيص' : 'Renew License',
                                        ),
                                      ),
                                    ),
                                  const SizedBox(width: 8),
                                  if (rec.isPlayableOffline && remainingDays <= 2)
                                    IconButton(
                                      tooltip: s.isArabic ? 'تجديد الترخيص' : 'Renew',
                                      onPressed: isBusy
                                          ? null
                                          : () => unawaited(
                                                ref
                                                    .read(
                                                        offlineDownloadControllerProvider.notifier)
                                                    .renewLicense(rec.licenseId),
                                              ),
                                      icon: const Icon(Icons.autorenew_rounded),
                                    ),
                                  IconButton(
                                    tooltip: s.isArabic ? 'حذف النسخة المحلية' : 'Delete Local Copy',
                                    color: AppTheme.dangerRed,
                                    onPressed: () => unawaited(
                                      ref
                                          .read(offlineDownloadControllerProvider.notifier)
                                          .deleteLocalDownload(rec.licenseId),
                                    ),
                                    icon: const Icon(Icons.delete_outline_rounded),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
      ),
    );
  }
}
