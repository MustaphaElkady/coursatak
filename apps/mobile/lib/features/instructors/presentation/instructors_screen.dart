import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

final instructorDetailProvider = FutureProvider.autoDispose
    .family<({InstructorSummaryModel instructor, List<CourseModel> courses}), String>(
  (ref, id) => ref.watch(learningRepositoryProvider).fetchInstructorDetail(id),
);

class InstructorsScreen extends ConsumerWidget {
  const InstructorsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final async = ref.watch(instructorsProvider);

    return Scaffold(
      appBar: AppBar(title: Text(s.featuredInstructors)),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => AsyncErrorView(
          message: s.emptyState,
          onRetry: () => ref.invalidate(instructorsProvider),
        ),
        data: (list) {
          if (list.isEmpty) {
            return EmptyPlaceholderView(icon: Icons.people_outline_rounded, title: s.emptyState);
          }
          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: list.length,
            separatorBuilder: (_, __) => const SizedBox(height: 12),
            itemBuilder: (context, idx) {
              final inst = list[idx];
              return Card(
                child: ListTile(
                  contentPadding: const EdgeInsets.all(16),
                  leading: CircleAvatar(
                    radius: 26,
                    backgroundColor: AppTheme.brandPrimary.withValues(alpha: 0.12),
                    child: const Icon(Icons.person_rounded, color: AppTheme.brandPrimary, size: 28),
                  ),
                  title: Text(
                    inst.localizedName(isArabic: s.isArabic),
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  subtitle: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(inst.specializationAr,
                          style: TextStyle(color: Theme.of(context).colorScheme.primary)),
                      if (inst.bioAr != null && inst.bioAr!.isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(inst.bioAr!, maxLines: 2, overflow: TextOverflow.ellipsis),
                        ),
                    ],
                  ),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => context.push('/instructors/${inst.id}'),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class InstructorDetailScreen extends ConsumerWidget {
  const InstructorDetailScreen({super.key, required this.instructorId});

  final String instructorId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final detailAsync = ref.watch(instructorDetailProvider(instructorId));

    return Scaffold(
      appBar: AppBar(title: Text(s.featuredInstructors)),
      body: detailAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (_, __) => AsyncErrorView(
          message: s.emptyState,
          onRetry: () => ref.invalidate(instructorDetailProvider(instructorId)),
        ),
        data: (data) => ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  children: [
                    CircleAvatar(
                      radius: 36,
                      backgroundColor: AppTheme.brandPrimary.withValues(alpha: 0.12),
                      child: const Icon(Icons.person_rounded, size: 40, color: AppTheme.brandPrimary),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      data.instructor.localizedName(isArabic: s.isArabic),
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      data.instructor.specializationAr,
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    if (data.instructor.bioAr != null) ...[
                      const SizedBox(height: 10),
                      Text(data.instructor.bioAr!, textAlign: TextAlign.center),
                    ],
                  ],
                ),
              ),
            ),
            const SizedBox(height: 18),
            Text(
              s.navCatalog,
              style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
            ),
            const SizedBox(height: 10),
            if (data.courses.isEmpty)
              EmptyPlaceholderView(icon: Icons.menu_book_outlined, title: s.emptyState)
            else
              ...data.courses.map(
                (c) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Card(
                    child: ListTile(
                      title: Text(c.localizedTitle(isArabic: s.isArabic),
                          style: const TextStyle(fontWeight: FontWeight.w700)),
                      subtitle: Text('${c.priceAmount} ${c.currency}'),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => context.push('/courses/${c.id}'),
                    ),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
