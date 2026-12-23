import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/networking/api_client.dart';
import '../models/domain_models.dart';
import 'core_providers.dart';

class LearningRepository {
  LearningRepository(this._api);

  final ApiClient _api;

  Future<StudentOverviewModel> fetchHomeOverview() => _api.get<StudentOverviewModel>(
        '/students/me/overview',
        parser: (json) => StudentOverviewModel.fromJson(json as Map<String, dynamic>),
      );

  Future<List<SubjectModel>> fetchSubjects() => _api.get<List<SubjectModel>>(
        '/subjects',
        parser: (json) => (json as List<dynamic>)
            .map((e) => SubjectModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<List<InstructorSummaryModel>> fetchInstructors() =>
      _api.get<List<InstructorSummaryModel>>(
        '/instructors',
        parser: (json) => (json as List<dynamic>)
            .map((e) => InstructorSummaryModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<({InstructorSummaryModel instructor, List<CourseModel> courses})> fetchInstructorDetail(
    String instructorId,
  ) =>
      _api.get(
        '/instructors/$instructorId',
        parser: (json) {
          final map = json as Map<String, dynamic>;
          final instructor = InstructorSummaryModel.fromJson(map);
          final courses = (map['courses'] as List<dynamic>?)
                  ?.map((e) => CourseModel.fromJson(e as Map<String, dynamic>))
                  .toList() ??
              const <CourseModel>[];
          return (instructor: instructor, courses: courses);
        },
      );

  Future<List<CourseModel>> fetchCourses({
    String? subjectId,
    String? instructorId,
    String? search,
  }) =>
      _api.get<List<CourseModel>>(
        '/courses',
        queryParameters: {
          if (subjectId != null && subjectId.isNotEmpty) 'subjectId': subjectId,
          if (instructorId != null && instructorId.isNotEmpty) 'instructorId': instructorId,
          if (search != null && search.trim().isNotEmpty) 'search': search.trim(),
          'limit': 50,
        },
        parser: (json) => (json as List<dynamic>)
            .map((e) => CourseModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<CourseModel> fetchCourseDetail(String courseId) => _api.get<CourseModel>(
        '/courses/$courseId',
        parser: (json) => CourseModel.fromJson(json as Map<String, dynamic>),
      );

  Future<EnrollmentSummaryModel> requestCourseEnrollment(String courseId) =>
      _api.post<EnrollmentSummaryModel>(
        '/enrollments',
        data: {'courseId': courseId},
        parser: (json) => EnrollmentSummaryModel.fromJson(json as Map<String, dynamic>),
      );

  Future<void> submitManualPayment({
    required String courseId,
    required String amount,
    required String paymentMethod,
    required String reference,
  }) async {
    await _api.post<bool>(
      '/payments',
      data: {
        'courseId': courseId,
        'amount': amount,
        'paymentMethod': paymentMethod,
        'reference': reference.trim(),
      },
      parser: (_) => true,
    );
  }

  Future<LessonDetailModel> fetchLessonDetail(String lessonId) => _api.get<LessonDetailModel>(
        '/lessons/$lessonId',
        parser: (json) => LessonDetailModel.fromJson(json as Map<String, dynamic>),
      );

  Future<List<CourseMaterialModel>> fetchCourseMaterials(String courseId) =>
      _api.get<List<CourseMaterialModel>>(
        '/courses/$courseId/materials',
        parser: (json) => (json as List<dynamic>)
            .map((e) => CourseMaterialModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<({String accessUrl, bool allowDownload, DateTime? expiresAt})> fetchSignedDocumentUrl(
    String materialId,
  ) =>
      _api.get(
        '/documents/$materialId/access-url',
        parser: (json) {
          final m = json as Map<String, dynamic>;
          return (
            accessUrl: m['accessUrl'] as String,
            allowDownload: (m['allowDownload'] as bool?) ?? true,
            expiresAt: m['expiresAt'] is String ? DateTime.tryParse(m['expiresAt'] as String) : null,
          );
        },
      );

  Future<List<DeviceBindingSummary>> fetchMyDevices() => _api.get<List<DeviceBindingSummary>>(
        '/devices/me',
        parser: (json) => (json as List<dynamic>)
            .map((e) => DeviceBindingSummary.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<List<OfflineLicenseModel>> fetchMyOfflineLicenses() => _api.get<List<OfflineLicenseModel>>(
        '/offline-licenses/me',
        parser: (json) => (json as List<dynamic>)
            .map((e) => OfflineLicenseModel.fromJson(e as Map<String, dynamic>))
            .toList(),
      );

  Future<({List<NotificationModel> items, int unreadCount})> fetchNotifications() async {
    final res = await _api.getWithMeta<List<NotificationModel>>(
      '/notifications/me',
      queryParameters: const {'limit': 50},
      parser: (json) => (json as List<dynamic>)
          .map((e) => NotificationModel.fromJson(e as Map<String, dynamic>))
          .toList(),
    );
    return (
      items: res.data,
      unreadCount: (res.meta['unreadCount'] as int?) ?? 0,
    );
  }

  Future<void> markNotificationRead(String id) async {
    await _api.patch<bool>('/notifications/$id/read', parser: (_) => true);
  }

  Future<void> markAllNotificationsRead() async {
    await _api.patch<bool>('/notifications/me/read-all', parser: (_) => true);
  }

  Future<StudentUserModel> updateOwnProfile({
    required String fullName,
    required String university,
    String? faculty,
    required String academicYear,
  }) =>
      _api.patch<StudentUserModel>(
        '/students/me/profile',
        data: {
          'fullName': fullName.trim(),
          'university': university.trim(),
          'faculty': faculty?.trim(),
          'academicYear': academicYear.trim(),
        },
        parser: (json) => StudentUserModel.fromJson(json as Map<String, dynamic>),
      );
}

final learningRepositoryProvider = Provider<LearningRepository>(
  (ref) => LearningRepository(ref.watch(apiClientProvider)),
);

final homeOverviewProvider = FutureProvider.autoDispose<StudentOverviewModel>(
  (ref) => ref.watch(learningRepositoryProvider).fetchHomeOverview(),
);

final subjectsProvider = FutureProvider.autoDispose<List<SubjectModel>>(
  (ref) => ref.watch(learningRepositoryProvider).fetchSubjects(),
);

final instructorsProvider = FutureProvider.autoDispose<List<InstructorSummaryModel>>(
  (ref) => ref.watch(learningRepositoryProvider).fetchInstructors(),
);
