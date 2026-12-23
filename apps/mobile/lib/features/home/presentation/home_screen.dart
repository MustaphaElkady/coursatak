import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final overviewAsync = ref.watch(homeOverviewProvider);
    final subjectsAsync = ref.watch(subjectsProvider);
    final instructorsAsync = ref.watch(instructorsProvider);

    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            Container(
              padding: const EdgeInsets.all(7),
              decoration: BoxDecoration(
                color: AppTheme.brandPrimary,
                borderRadius: BorderRadius.circular(10),
              ),
              child: const Icon(Icons.science_rounded, color: Colors.white, size: 18),
            ),
            const SizedBox(width: 10),
            Text(s.appName),
          ],
        ),
        actions: [
          IconButton(
            tooltip: s.notificationsTitle,
            onPressed: () => context.push('/notifications'),
            icon: Badge(
              isLabelVisible: (overviewAsync.valueOrNull?.unreadNotificationsCount ?? 0) > 0,
              label: Text('${overviewAsync.valueOrNull?.unreadNotificationsCount ?? 0}'),
              child: const Icon(Icons.notifications_outlined),
            ),
          ),
          IconButton(
            tooltip: s.settingsTitle,
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async {
          ref.invalidate(homeOverviewProvider);
          ref.invalidate(subjectsProvider);
          ref.invalidate(instructorsProvider);
        },
        child: overviewAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (err, _) {
            final msg = err is ApiException
                ? err.localizedMessage(isArabic: s.isArabic)
                : s.emptyState;
            return AsyncErrorView(
              message: msg,
              onRetry: () => ref.invalidate(homeOverviewProvider),
            );
          },
          data: (overview) {
            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                // Greeting Hero Card
                Container(
                  padding: const EdgeInsets.all(20),
                  decoration: BoxDecoration(
                    gradient: const LinearGradient(
                      colors: [AppTheme.brandPrimary, Color(0xFF0F4C41)],
                      begin: AlignmentDirectional.topStart,
                      end: AlignmentDirectional.bottomEnd,
                    ),
                    borderRadius: BorderRadius.circular(22),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${s.welcomeBack} ${overview.student.fullName}',
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 20,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 6),
                      if (overview.student.studentProfile != null)
                        Text(
                          '${overview.student.studentProfile!.university} • ${overview.student.studentProfile!.academicYear}',
                          style: TextStyle(color: Colors.white.withValues(alpha: 0.85), fontSize: 13),
                        ),
                      const SizedBox(height: 16),
                      Row(
                        children: [
                          Expanded(
                            child: FilledButton.tonalIcon(
                              style: FilledButton.styleFrom(
                                backgroundColor: Colors.white.withValues(alpha: 0.18),
                                foregroundColor: Colors.white,
                                minimumSize: const Size.fromHeight(42),
                              ),
                              onPressed: () => context.go('/downloads'),
                              icon: const Icon(Icons.download_for_offline_outlined, size: 18),
                              label: Text(
                                s.offlineShortcut,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 22),

                // Active Enrolled Courses
                _SectionHeader(
                  title: s.myActiveCourses,
                  actionLabel: s.navCatalog,
                  onAction: () => context.go('/catalog'),
                ),
                const SizedBox(height: 10),
                if (overview.activeCourses.isEmpty)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        children: [
                          Text(
                            s.isArabic
                                ? 'لا توجد كورسات مفعلة حالياً — تصفح الكورسات واطلب الاشتراك.'
                                : 'No active courses yet — explore the catalog to enroll.',
                            textAlign: TextAlign.center,
                          ),
                          const SizedBox(height: 12),
                          OutlinedButton(
                            onPressed: () => context.go('/catalog'),
                            child: Text(s.navCatalog),
                          ),
                        ],
                      ),
                    ),
                  )
                else
                  SizedBox(
                    height: 158,
                    child: ListView.separated(
                      scrollDirection: Axis.horizontal,
                      itemCount: overview.activeCourses.length,
                      separatorBuilder: (_, __) => const SizedBox(width: 12),
                      itemBuilder: (context, index) {
                        final course = overview.activeCourses[index];
                        return SizedBox(
                          width: 260,
                          child: InkWell(
                            borderRadius: BorderRadius.circular(18),
                            onTap: () => context.push('/courses/${course.id}'),
                            child: Card(
                              child: Padding(
                                padding: const EdgeInsets.all(16),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            course.subject.localizedName(isArabic: s.isArabic),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              color: Theme.of(context).colorScheme.primary,
                                              fontSize: 12,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                        const StatusPill(status: 'ACTIVE'),
                                      ],
                                    ),
                                    const SizedBox(height: 10),
                                    Text(
                                      course.localizedTitle(isArabic: s.isArabic),
                                      maxLines: 2,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w800,
                                        fontSize: 15,
                                      ),
                                    ),
                                    const Spacer(),
                                    Text(
                                      course.instructor.localizedName(isArabic: s.isArabic),
                                      style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        );
                      },
                    ),
                  ),

                // Continue Learning Progress
                if (overview.recentProgress.isNotEmpty) ...[
                  const SizedBox(height: 22),
                  _SectionHeader(title: s.continueLearning),
                  const SizedBox(height: 10),
                  ...overview.recentProgress.map(
                    (prog) => Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Card(
                        child: ListTile(
                          leading: CircleAvatar(
                            backgroundColor: AppTheme.brandPrimary.withValues(alpha: 0.12),
                            child: const Icon(Icons.play_lesson_rounded, color: AppTheme.brandPrimary),
                          ),
                          title: Text(
                            prog.lessonTitleAr ?? prog.lessonId,
                            style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                          ),
                          subtitle: Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: LinearProgressIndicator(
                              value: prog.completionPercentage / 100.0,
                              borderRadius: BorderRadius.circular(99),
                            ),
                          ),
                          trailing: Text(
                            '${prog.completionPercentage}%',
                            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 12),
                          ),
                          onTap: () => context.push('/lessons/${prog.lessonId}'),
                        ),
                      ),
                    ),
                  ),
                ],

                // Backend-Driven Multi-Subject Discovery
                const SizedBox(height: 22),
                _SectionHeader(
                  title: s.browseSubjects,
                  actionLabel: s.allSubjects,
                  onAction: () => context.push('/subjects'),
                ),
                const SizedBox(height: 10),
                subjectsAsync.when(
                  loading: () => const SizedBox(height: 44, child: Center(child: LinearProgressIndicator())),
                  error: (_, __) => const SizedBox.shrink(),
                  data: (subjects) => Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: subjects
                        .map(
                          (sub) => ActionChip(
                            avatar: const Icon(Icons.science_outlined, size: 16),
                            label: Text(sub.localizedName(isArabic: s.isArabic)),
                            onPressed: () => context.go('/catalog?subjectId=${sub.id}'),
                          ),
                        )
                        .toList(),
                  ),
                ),

                // Featured Instructors
                const SizedBox(height: 22),
                _SectionHeader(
                  title: s.featuredInstructors,
                  actionLabel: s.allInstructors,
                  onAction: () => context.push('/instructors'),
                ),
                const SizedBox(height: 10),
                instructorsAsync.when(
                  loading: () => const SizedBox(height: 80, child: Center(child: CircularProgressIndicator())),
                  error: (_, __) => const SizedBox.shrink(),
                  data: (instructors) => Column(
                    children: instructors
                        .take(4)
                        .map(
                          (inst) => Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: Card(
                              child: ListTile(
                                leading: CircleAvatar(
                                  backgroundColor: AppTheme.brandSecondary.withValues(alpha: 0.14),
                                  child: const Icon(Icons.person_rounded, color: AppTheme.brandPrimary),
                                ),
                                title: Text(
                                  inst.localizedName(isArabic: s.isArabic),
                                  style: const TextStyle(fontWeight: FontWeight.w700),
                                ),
                                subtitle: Text(inst.specializationAr),
                                trailing: const Icon(Icons.chevron_right_rounded),
                                onTap: () => context.push('/instructors/${inst.id}'),
                              ),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}

class _SectionHeader extends StatelessWidget {
  const _SectionHeader({required this.title, this.actionLabel, this.onAction});

  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          title,
          style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
        ),
        if (actionLabel != null && onAction != null)
          TextButton(onPressed: onAction, child: Text(actionLabel!)),
      ],
    );
  }
}
