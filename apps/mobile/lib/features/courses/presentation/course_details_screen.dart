import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

final courseDetailProvider = FutureProvider.autoDispose.family<CourseModel, String>(
  (ref, courseId) => ref.watch(learningRepositoryProvider).fetchCourseDetail(courseId),
);

class CourseDetailsScreen extends ConsumerStatefulWidget {
  const CourseDetailsScreen({super.key, required this.courseId});

  final String courseId;

  @override
  ConsumerState<CourseDetailsScreen> createState() => _CourseDetailsScreenState();
}

class _CourseDetailsScreenState extends ConsumerState<CourseDetailsScreen> {
  bool _submitting = false;

  Future<void> _requestEnrollment(CourseModel course) async {
    setState(() => _submitting = true);
    try {
      await ref.read(learningRepositoryProvider).requestCourseEnrollment(course.id);
      ref.invalidate(courseDetailProvider(widget.courseId));
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            AppStrings.of(context).isArabic
                ? 'تم إرسال طلب الاشتراك بنجاح وهو الآن قيد مراجعة الإدارة.'
                : 'Enrollment request submitted for admin approval.',
          ),
        ),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(e.localizedMessage(isArabic: AppStrings.of(context).isArabic))),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _showPaymentSheet(CourseModel course) async {
    final s = AppStrings.of(context);
    final refCtrl = TextEditingController();
    var method = 'VODAFONE_CASH';

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 24),
        child: StatefulBuilder(
          builder: (ctx, setSheetState) => Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                s.submitPaymentRef,
                style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 14),
              DropdownButtonFormField<String>(
                initialValue: method,
                items: const [
                  DropdownMenuItem(value: 'VODAFONE_CASH', child: Text('Vodafone Cash')),
                  DropdownMenuItem(value: 'INSTAPAY', child: Text('InstaPay')),
                  DropdownMenuItem(value: 'BANK_TRANSFER', child: Text('Bank Transfer')),
                  DropdownMenuItem(value: 'CENTER_CASH', child: Text('Center Receipt')),
                ],
                onChanged: (v) => setSheetState(() => method = v ?? 'VODAFONE_CASH'),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: refCtrl,
                textDirection: TextDirection.ltr,
                decoration: InputDecoration(
                  labelText: s.isArabic ? 'رقم العملية / المرجع' : 'Transaction Reference',
                ),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () async {
                  if (refCtrl.text.trim().isEmpty) return;
                  try {
                    await ref.read(learningRepositoryProvider).submitManualPayment(
                          courseId: course.id,
                          amount: course.priceAmount,
                          paymentMethod: method,
                          reference: refCtrl.text,
                        );
                    if (ctx.mounted) Navigator.of(ctx).pop();
                    if (mounted) {
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(
                            s.isArabic
                                ? 'تم تسجيل مرجع الدفع بنجاح بانتظار المراجعة اليدوية.'
                                : 'Payment reference submitted for manual verification.',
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
                  }
                },
                child: Text(s.save),
              ),
            ],
          ),
        ),
      ),
    );
    refCtrl.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final detailAsync = ref.watch(courseDetailProvider(widget.courseId));

    return Scaffold(
      appBar: AppBar(title: Text(s.navCatalog)),
      body: detailAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => AsyncErrorView(
          message: err is ApiException
              ? err.localizedMessage(isArabic: s.isArabic)
              : s.emptyState,
          onRetry: () => ref.invalidate(courseDetailProvider(widget.courseId)),
        ),
        data: (course) {
          final entitled = course.isEntitled;
          final enrollment = course.viewerEnrollment;

          return ListView(
            padding: const EdgeInsets.all(16),
            children: [
              // Course Header Card
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(18),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            course.subject.localizedName(isArabic: s.isArabic),
                            style: const TextStyle(
                              color: AppTheme.brandPrimary,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          Text(
                            '${course.priceAmount} ${course.currency}',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              color: AppTheme.brandPrimary,
                              fontSize: 16,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      Text(
                        course.localizedTitle(isArabic: s.isArabic),
                        style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 6),
                      InkWell(
                        onTap: () => context.push('/instructors/${course.instructor.id}'),
                        child: Text(
                          course.instructor.localizedName(isArabic: s.isArabic),
                          style: TextStyle(
                            color: Colors.grey.shade700,
                            fontWeight: FontWeight.w600,
                            decoration: TextDecoration.underline,
                          ),
                        ),
                      ),
                      if (course.descriptionAr != null && course.descriptionAr!.isNotEmpty) ...[
                        const SizedBox(height: 10),
                        Text(course.descriptionAr!, style: const TextStyle(height: 1.5)),
                      ],
                    ],
                  ),
                ),
              ),

              const SizedBox(height: 14),

              // Explicit Enrollment Access State Banner (never bypasses ACTIVE requirement!)
              _EnrollmentBanner(
                course: course,
                enrollment: enrollment,
                submitting: _submitting,
                onRequestEnrollment: () => _requestEnrollment(course),
                onSubmitPayment: () => _showPaymentSheet(course),
              ),

              if (entitled) ...[
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () => context.push('/courses/${course.id}/materials'),
                  icon: const Icon(Icons.picture_as_pdf_outlined),
                  label: Text(s.pdfMaterials),
                ),
              ],

              const SizedBox(height: 20),
              Text(
                s.sectionsTitle,
                style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),

              if (course.sections.isEmpty)
                EmptyPlaceholderView(icon: Icons.layers_outlined, title: s.emptyState)
              else
                ...course.sections.map(
                  (section) => Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Card(
                      child: ExpansionTile(
                        initiallyExpanded: true,
                        shape: const Border(),
                        title: Text(
                          section.titleAr,
                          style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 15),
                        ),
                        subtitle: Text(
                          s.isArabic
                              ? '${section.lessons.length} محاضرات'
                              : '${section.lessons.length} lessons',
                        ),
                        children: section.lessons
                            .map(
                              (lesson) => ListTile(
                                leading: Icon(
                                  entitled
                                      ? Icons.play_circle_outline_rounded
                                      : Icons.lock_outline_rounded,
                                  color: entitled ? AppTheme.brandPrimary : Colors.grey,
                                ),
                                title: Text(
                                  lesson.localizedTitle(isArabic: s.isArabic),
                                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
                                ),
                                subtitle: lesson.durationSeconds > 0
                                    ? Text('${(lesson.durationSeconds / 60).ceil()} min')
                                    : null,
                                trailing: entitled
                                    ? const Icon(Icons.chevron_right_rounded)
                                    : null,
                                onTap: entitled
                                    ? () => context.push('/lessons/${lesson.id}')
                                    : () {
                                        ScaffoldMessenger.of(context).showSnackBar(
                                          SnackBar(content: Text(s.courseLocked)),
                                        );
                                      },
                              ),
                            )
                            .toList(),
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

class _EnrollmentBanner extends StatelessWidget {
  const _EnrollmentBanner({
    required this.course,
    required this.enrollment,
    required this.submitting,
    required this.onRequestEnrollment,
    required this.onSubmitPayment,
  });

  final CourseModel course;
  final EnrollmentSummaryModel? enrollment;
  final bool submitting;
  final VoidCallback onRequestEnrollment;
  final VoidCallback onSubmitPayment;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    if (course.isEntitled) {
      return Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: const Color(0xFFDCFCE7),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(
          children: [
            const Icon(Icons.verified_rounded, color: Color(0xFF166534)),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                s.enrollmentActive,
                style: const TextStyle(
                  color: Color(0xFF166534),
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ),
      );
    }

    final statusText = switch (enrollment?.status) {
      'PENDING' => s.enrollmentPending,
      'EXPIRED' => s.enrollmentExpired,
      'REVOKED' => s.enrollmentRevoked,
      _ => s.courseLocked,
    };

    return Card(
      color: const Color(0xFFFFFBEB),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(Icons.lock_clock_outlined, color: Color(0xFFD97706)),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    statusText,
                    style: const TextStyle(
                      color: Color(0xFF92400E),
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              s.isArabic
                  ? 'يتطلب فتح محاضرات ومذكرات هذا الكورس موافقة الإدارة بعد التحقق من الدفع.'
                  : 'Accessing this course requires administrative approval after payment verification.',
              style: const TextStyle(fontSize: 12.5, color: Color(0xFF78350F)),
            ),
            const SizedBox(height: 14),
            if (enrollment == null || enrollment!.status == 'EXPIRED')
              FilledButton(
                onPressed: submitting ? null : onRequestEnrollment,
                child: Text(s.requestEnrollment),
              ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              onPressed: onSubmitPayment,
              icon: const Icon(Icons.receipt_long_outlined, size: 18),
              label: Text(s.submitPaymentRef),
            ),
          ],
        ),
      ),
    );
  }
}
