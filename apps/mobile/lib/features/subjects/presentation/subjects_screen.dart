import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

class SubjectsScreen extends ConsumerWidget {
  const SubjectsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final subjectsAsync = ref.watch(subjectsProvider);

    return Scaffold(
      appBar: AppBar(title: Text(s.browseSubjects)),
      body: subjectsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => AsyncErrorView(
          message: s.emptyState,
          onRetry: () => ref.invalidate(subjectsProvider),
        ),
        data: (subjects) {
          if (subjects.isEmpty) {
            return EmptyPlaceholderView(
              icon: Icons.science_outlined,
              title: s.emptyState,
            );
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: subjects.length,
            separatorBuilder: (_, __) => const SizedBox(height: 12),
            itemBuilder: (context, index) {
              final sub = subjects[index];
              return Card(
                child: ListTile(
                  contentPadding: const EdgeInsets.all(16),
                  leading: CircleAvatar(
                    radius: 24,
                    backgroundColor: AppTheme.brandPrimary.withValues(alpha: 0.12),
                    child: const Icon(Icons.science_rounded, color: AppTheme.brandPrimary),
                  ),
                  title: Text(
                    sub.localizedName(isArabic: s.isArabic),
                    style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16),
                  ),
                  subtitle: sub.descriptionAr != null ? Text(sub.descriptionAr!) : null,
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => context.go('/catalog?subjectId=${sub.id}'),
                ),
              );
            },
          );
        },
      ),
    );
  }
}
