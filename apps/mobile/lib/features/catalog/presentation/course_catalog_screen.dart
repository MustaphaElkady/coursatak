import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

class CatalogFilter {
  const CatalogFilter({this.subjectId, this.instructorId, this.search = ''});

  final String? subjectId;
  final String? instructorId;
  final String search;

  @override
  bool operator ==(Object other) =>
      other is CatalogFilter &&
      other.subjectId == subjectId &&
      other.instructorId == instructorId &&
      other.search == search;

  @override
  int get hashCode => Object.hash(subjectId, instructorId, search);
}

final catalogCoursesProvider =
    FutureProvider.autoDispose.family<List<CourseModel>, CatalogFilter>(
  (ref, filter) => ref.watch(learningRepositoryProvider).fetchCourses(
        subjectId: filter.subjectId,
        instructorId: filter.instructorId,
        search: filter.search,
      ),
);

class CourseCatalogScreen extends ConsumerStatefulWidget {
  const CourseCatalogScreen({super.key, this.initialSubjectId});

  final String? initialSubjectId;

  @override
  ConsumerState<CourseCatalogScreen> createState() => _CourseCatalogScreenState();
}

class _CourseCatalogScreenState extends ConsumerState<CourseCatalogScreen> {
  final _searchCtrl = TextEditingController();
  String? _selectedSubjectId;
  String? _selectedInstructorId;
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _selectedSubjectId = widget.initialSubjectId;
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final subjectsAsync = ref.watch(subjectsProvider);
    final instructorsAsync = ref.watch(instructorsProvider);

    final filter = CatalogFilter(
      subjectId: _selectedSubjectId,
      instructorId: _selectedInstructorId,
      search: _searchQuery,
    );
    final coursesAsync = ref.watch(catalogCoursesProvider(filter));

    return Scaffold(
      appBar: AppBar(title: Text(s.navCatalog)),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
            child: TextField(
              controller: _searchCtrl,
              decoration: InputDecoration(
                hintText: s.searchCourses,
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _searchQuery.isNotEmpty
                    ? IconButton(
                        onPressed: () {
                          _searchCtrl.clear();
                          setState(() => _searchQuery = '');
                        },
                        icon: const Icon(Icons.clear_rounded),
                      )
                    : null,
              ),
              onSubmitted: (v) => setState(() => _searchQuery = v.trim()),
              onChanged: (v) => setState(() => _searchQuery = v.trim()),
            ),
          ),

          // Multi-subject filter chips (backend-driven)
          subjectsAsync.when(
            loading: () => const SizedBox.shrink(),
            error: (_, __) => const SizedBox.shrink(),
            data: (subjects) => SizedBox(
              height: 44,
              child: ListView(
                padding: const EdgeInsets.symmetric(horizontal: 16),
                scrollDirection: Axis.horizontal,
                children: [
                  ChoiceChip(
                    label: Text(s.allSubjects),
                    selected: _selectedSubjectId == null,
                    onSelected: (_) => setState(() => _selectedSubjectId = null),
                  ),
                  const SizedBox(width: 8),
                  ...subjects.map(
                    (sub) => Padding(
                      padding: const EdgeInsetsDirectional.only(end: 8),
                      child: ChoiceChip(
                        label: Text(sub.localizedName(isArabic: s.isArabic)),
                        selected: _selectedSubjectId == sub.id,
                        onSelected: (_) => setState(() => _selectedSubjectId = sub.id),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),

          // Instructor filter chips
          instructorsAsync.when(
            loading: () => const SizedBox.shrink(),
            error: (_, __) => const SizedBox.shrink(),
            data: (instructors) => instructors.isEmpty
                ? const SizedBox.shrink()
                : SizedBox(
                    height: 44,
                    child: ListView(
                      padding: const EdgeInsets.symmetric(horizontal: 16),
                      scrollDirection: Axis.horizontal,
                      children: [
                        FilterChip(
                          label: Text(s.allInstructors),
                          selected: _selectedInstructorId == null,
                          onSelected: (_) => setState(() => _selectedInstructorId = null),
                        ),
                        const SizedBox(width: 8),
                        ...instructors.map(
                          (inst) => Padding(
                            padding: const EdgeInsetsDirectional.only(end: 8),
                            child: FilterChip(
                              label: Text(inst.localizedName(isArabic: s.isArabic)),
                              selected: _selectedInstructorId == inst.id,
                              onSelected: (_) => setState(
                                () => _selectedInstructorId =
                                    _selectedInstructorId == inst.id ? null : inst.id,
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
          ),

          const SizedBox(height: 6),

          Expanded(
            child: coursesAsync.when(
              loading: () => const Center(child: CircularProgressIndicator()),
              error: (err, _) => AsyncErrorView(
                message: err is ApiException
                    ? err.localizedMessage(isArabic: s.isArabic)
                    : s.emptyState,
                onRetry: () => ref.invalidate(catalogCoursesProvider(filter)),
              ),
              data: (courses) {
                if (courses.isEmpty) {
                  return EmptyPlaceholderView(
                    icon: Icons.menu_book_outlined,
                    title: s.emptyState,
                  );
                }

                return ListView.separated(
                  padding: const EdgeInsets.all(16),
                  itemCount: courses.length,
                  separatorBuilder: (_, __) => const SizedBox(height: 12),
                  itemBuilder: (context, idx) {
                    final course = courses[idx];
                    return InkWell(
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
                                  Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                    decoration: BoxDecoration(
                                      color: AppTheme.brandPrimary.withValues(alpha: 0.1),
                                      borderRadius: BorderRadius.circular(8),
                                    ),
                                    child: Text(
                                      course.subject.localizedName(isArabic: s.isArabic),
                                      style: const TextStyle(
                                        color: AppTheme.brandPrimary,
                                        fontWeight: FontWeight.w700,
                                        fontSize: 12,
                                      ),
                                    ),
                                  ),
                                  _EnrollmentChip(enrollment: course.viewerEnrollment),
                                ],
                              ),
                              const SizedBox(height: 10),
                              Text(
                                course.localizedTitle(isArabic: s.isArabic),
                                style: const TextStyle(
                                  fontSize: 16.5,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                              if (course.descriptionAr != null &&
                                  course.descriptionAr!.isNotEmpty) ...[
                                const SizedBox(height: 6),
                                Text(
                                  course.descriptionAr!,
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                                ),
                              ],
                              const SizedBox(height: 12),
                              Row(
                                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                                children: [
                                  Row(
                                    children: [
                                      const Icon(Icons.person_outline_rounded, size: 16),
                                      const SizedBox(width: 6),
                                      Text(
                                        course.instructor.localizedName(isArabic: s.isArabic),
                                        style: const TextStyle(
                                            fontSize: 12.5, fontWeight: FontWeight.w600),
                                      ),
                                    ],
                                  ),
                                  Text(
                                    '${course.priceAmount} ${course.currency}',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w800,
                                      color: AppTheme.brandPrimary,
                                    ),
                                  ),
                                ],
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _EnrollmentChip extends StatelessWidget {
  const _EnrollmentChip({required this.enrollment});

  final EnrollmentSummaryModel? enrollment;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    if (enrollment == null) {
      return Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.lock_outline_rounded, size: 14, color: Colors.grey.shade600),
          const SizedBox(width: 4),
          Text(
            s.isArabic ? 'مغلق' : 'Locked',
            style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.grey.shade700),
          ),
        ],
      );
    }
    return StatusPill(status: enrollment!.status);
  }
}
