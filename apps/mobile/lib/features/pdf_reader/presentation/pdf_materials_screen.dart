import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

final courseMaterialsProvider =
    FutureProvider.autoDispose.family<List<CourseMaterialModel>, String>(
  (ref, courseId) => ref.watch(learningRepositoryProvider).fetchCourseMaterials(courseId),
);

/// Authenticated PDF Materials screen.
/// Always retrieves short-lived signed access URLs from `GET /documents/:materialId/access-url`
/// after backend 3-gate verification — never relies on permanent public file URLs.
class PdfMaterialsScreen extends ConsumerStatefulWidget {
  const PdfMaterialsScreen({super.key, required this.courseId});

  final String courseId;

  @override
  ConsumerState<PdfMaterialsScreen> createState() => _PdfMaterialsScreenState();
}

class _PdfMaterialsScreenState extends ConsumerState<PdfMaterialsScreen> {
  String? _openingMaterialId;

  Future<void> _openMaterial(CourseMaterialModel material) async {
    final s = AppStrings.of(context);
    setState(() => _openingMaterialId = material.id);
    try {
      final signed = await ref
          .read(learningRepositoryProvider)
          .fetchSignedDocumentUrl(material.id);
      final uri = Uri.parse(signed.accessUrl);
      final launched = await launchUrl(uri, mode: LaunchMode.inAppBrowserView);
      if (!launched && mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(
              s.isArabic ? 'تعذر فتح عارض PDF على هذا الجهاز.' : 'Unable to open PDF viewer.',
            ),
          ),
        );
      }
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(e.localizedMessage(isArabic: s.isArabic))),
        );
      }
    } finally {
      if (mounted) setState(() => _openingMaterialId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final async = ref.watch(courseMaterialsProvider(widget.courseId));

    return Scaffold(
      appBar: AppBar(title: Text(s.pdfMaterials)),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => AsyncErrorView(
          message: err is ApiException
              ? err.localizedMessage(isArabic: s.isArabic)
              : s.emptyState,
          onRetry: () => ref.invalidate(courseMaterialsProvider(widget.courseId)),
        ),
        data: (materials) {
          if (materials.isEmpty) {
            return EmptyPlaceholderView(
              icon: Icons.picture_as_pdf_outlined,
              title: s.emptyState,
            );
          }

          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: materials.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, idx) {
              final item = materials[idx];
              final isOpening = _openingMaterialId == item.id;
              return Card(
                child: ListTile(
                  contentPadding: const EdgeInsets.all(14),
                  leading: const CircleAvatar(
                    backgroundColor: Color(0xFFFEE2E2),
                    child: Icon(Icons.picture_as_pdf_rounded, color: AppTheme.dangerRed),
                  ),
                  title: Text(
                    item.titleAr,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text(
                    item.allowDownload
                        ? (s.isArabic ? 'مذكرة PDF محمية بروابط مؤقتة' : 'Protected short-lived PDF link')
                        : (s.isArabic ? 'للمعاينة فقط بدون تحميل' : 'View-only protected PDF'),
                  ),
                  trailing: isOpening
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : const Icon(Icons.open_in_new_rounded),
                  onTap: isOpening ? null : () => _openMaterial(item),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
