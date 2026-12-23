import 'package:equatable/equatable.dart';

class StudentProfileModel extends Equatable {
  const StudentProfileModel({
    required this.studentCode,
    required this.university,
    required this.academicYear,
    this.faculty,
  });

  final String studentCode;
  final String university;
  final String? faculty;
  final String academicYear;

  factory StudentProfileModel.fromJson(Map<String, dynamic> json) => StudentProfileModel(
        studentCode: (json['studentCode'] as String?) ?? '',
        university: (json['university'] as String?) ?? '',
        faculty: json['faculty'] as String?,
        academicYear: (json['academicYear'] as String?) ?? '',
      );

  @override
  List<Object?> get props => [studentCode, university, faculty, academicYear];
}

class DeviceBindingSummary extends Equatable {
  const DeviceBindingSummary({
    required this.id,
    required this.platform,
    required this.deviceModel,
    required this.osVersion,
    required this.attestationStatus,
    required this.status,
    this.appInstanceId,
    this.firstBoundAt,
    this.lastSeenAt,
  });

  final String id;
  final String? appInstanceId;
  final String platform;
  final String deviceModel;
  final String osVersion;
  final String attestationStatus;
  final String status;
  final DateTime? firstBoundAt;
  final DateTime? lastSeenAt;

  factory DeviceBindingSummary.fromJson(Map<String, dynamic> json) => DeviceBindingSummary(
        id: (json['id'] as String?) ?? '',
        appInstanceId: json['appInstanceId'] as String?,
        platform: (json['platform'] as String?) ?? 'ANDROID',
        deviceModel: (json['deviceModel'] as String?) ?? '',
        osVersion: (json['osVersion'] as String?) ?? '',
        attestationStatus: (json['attestationStatus'] as String?) ?? 'UNVERIFIED',
        status: (json['status'] as String?) ?? 'ACTIVE',
        firstBoundAt: _parseDate(json['firstBoundAt']),
        lastSeenAt: _parseDate(json['lastSeenAt']),
      );

  @override
  List<Object?> get props => [id, appInstanceId, platform, deviceModel, status, attestationStatus];
}

class StudentUserModel extends Equatable {
  const StudentUserModel({
    required this.id,
    required this.fullName,
    required this.phone,
    required this.status,
    required this.roles,
    this.email,
    this.studentProfile,
    this.activeDeviceBinding,
  });

  final String id;
  final String fullName;
  final String phone;
  final String? email;
  final String status;
  final List<String> roles;
  final StudentProfileModel? studentProfile;
  final DeviceBindingSummary? activeDeviceBinding;

  factory StudentUserModel.fromJson(Map<String, dynamic> json) => StudentUserModel(
        id: (json['id'] as String?) ?? '',
        fullName: (json['fullName'] as String?) ?? '',
        phone: (json['phone'] as String?) ?? '',
        email: json['email'] as String?,
        status: (json['status'] as String?) ?? 'PENDING',
        roles: (json['roles'] as List<dynamic>?)?.map((e) => e.toString()).toList() ?? const ['STUDENT'],
        studentProfile: json['studentProfile'] is Map<String, dynamic>
            ? StudentProfileModel.fromJson(json['studentProfile'] as Map<String, dynamic>)
            : null,
        activeDeviceBinding: json['activeDeviceBinding'] is Map<String, dynamic>
            ? DeviceBindingSummary.fromJson(json['activeDeviceBinding'] as Map<String, dynamic>)
            : null,
      );

  @override
  List<Object?> get props => [id, fullName, phone, email, status, roles, studentProfile, activeDeviceBinding];
}

class SubjectModel extends Equatable {
  const SubjectModel({
    required this.id,
    required this.nameAr,
    required this.slug,
    this.nameEn,
    this.descriptionAr,
    this.coursesCount = 0,
  });

  final String id;
  final String nameAr;
  final String? nameEn;
  final String slug;
  final String? descriptionAr;
  final int coursesCount;

  String localizedName({required bool isArabic}) =>
      isArabic ? nameAr : (nameEn?.isNotEmpty == true ? nameEn! : nameAr);

  factory SubjectModel.fromJson(Map<String, dynamic> json) {
    final countMap = json['_count'] as Map<String, dynamic>?;
    return SubjectModel(
      id: (json['id'] as String?) ?? '',
      nameAr: (json['nameAr'] as String?) ?? '',
      nameEn: json['nameEn'] as String?,
      slug: (json['slug'] as String?) ?? '',
      descriptionAr: json['descriptionAr'] as String?,
      coursesCount: (countMap?['courses'] as int?) ?? 0,
    );
  }

  @override
  List<Object?> get props => [id, nameAr, nameEn, slug, coursesCount];
}

class InstructorSummaryModel extends Equatable {
  const InstructorSummaryModel({
    required this.id,
    required this.displayNameAr,
    required this.specializationAr,
    this.displayNameEn,
    this.bioAr,
    this.coursesCount = 0,
  });

  final String id;
  final String displayNameAr;
  final String? displayNameEn;
  final String specializationAr;
  final String? bioAr;
  final int coursesCount;

  String localizedName({required bool isArabic}) =>
      isArabic ? displayNameAr : (displayNameEn?.isNotEmpty == true ? displayNameEn! : displayNameAr);

  factory InstructorSummaryModel.fromJson(Map<String, dynamic> json) {
    final countMap = json['_count'] as Map<String, dynamic>?;
    return InstructorSummaryModel(
      id: (json['id'] as String?) ?? '',
      displayNameAr: (json['displayNameAr'] as String?) ?? '',
      displayNameEn: json['displayNameEn'] as String?,
      specializationAr: (json['specializationAr'] as String?) ?? '',
      bioAr: json['bioAr'] as String?,
      coursesCount: (countMap?['courses'] as int?) ?? 0,
    );
  }

  @override
  List<Object?> get props => [id, displayNameAr, specializationAr, coursesCount];
}

class EnrollmentSummaryModel extends Equatable {
  const EnrollmentSummaryModel({
    required this.id,
    required this.status,
    this.courseId,
    this.expiresAt,
  });

  final String id;
  final String? courseId;
  final String status; // PENDING | ACTIVE | EXPIRED | REVOKED | REJECTED
  final DateTime? expiresAt;

  bool get isActivelyEntitled {
    if (status != 'ACTIVE') return false;
    if (expiresAt != null && expiresAt!.isBefore(DateTime.now())) return false;
    return true;
  }

  factory EnrollmentSummaryModel.fromJson(Map<String, dynamic> json) => EnrollmentSummaryModel(
        id: (json['id'] as String?) ?? '',
        courseId: json['courseId'] as String?,
        status: (json['status'] as String?) ?? 'PENDING',
        expiresAt: _parseDate(json['expiresAt']),
      );

  @override
  List<Object?> get props => [id, courseId, status, expiresAt];
}

class LessonSummaryModel extends Equatable {
  const LessonSummaryModel({
    required this.id,
    required this.titleAr,
    required this.position,
    required this.durationSeconds,
    required this.isPublished,
    required this.allowOfflineDownload,
    this.titleEn,
    this.descriptionAr,
    this.videoAssetId,
  });

  final String id;
  final String titleAr;
  final String? titleEn;
  final String? descriptionAr;
  final int position;
  final int durationSeconds;
  final bool isPublished;
  final bool allowOfflineDownload;
  final String? videoAssetId;

  String localizedTitle({required bool isArabic}) =>
      isArabic ? titleAr : (titleEn?.isNotEmpty == true ? titleEn! : titleAr);

  factory LessonSummaryModel.fromJson(Map<String, dynamic> json) => LessonSummaryModel(
        id: (json['id'] as String?) ?? '',
        titleAr: (json['titleAr'] as String?) ?? '',
        titleEn: json['titleEn'] as String?,
        descriptionAr: json['descriptionAr'] as String?,
        position: (json['position'] as int?) ?? 0,
        durationSeconds: (json['durationSeconds'] as int?) ?? 0,
        isPublished: (json['isPublished'] as bool?) ?? true,
        allowOfflineDownload: (json['allowOfflineDownload'] as bool?) ?? true,
        videoAssetId: json['videoAssetId'] as String?,
      );

  @override
  List<Object?> get props => [id, titleAr, position, durationSeconds, videoAssetId];
}

class CourseSectionModel extends Equatable {
  const CourseSectionModel({
    required this.id,
    required this.titleAr,
    required this.position,
    required this.lessons,
    this.titleEn,
  });

  final String id;
  final String titleAr;
  final String? titleEn;
  final int position;
  final List<LessonSummaryModel> lessons;

  factory CourseSectionModel.fromJson(Map<String, dynamic> json) => CourseSectionModel(
        id: (json['id'] as String?) ?? '',
        titleAr: (json['titleAr'] as String?) ?? '',
        titleEn: json['titleEn'] as String?,
        position: (json['position'] as int?) ?? 0,
        lessons: (json['lessons'] as List<dynamic>?)
                ?.map((e) => LessonSummaryModel.fromJson(e as Map<String, dynamic>))
                .toList() ??
            const [],
      );

  @override
  List<Object?> get props => [id, titleAr, position, lessons];
}

class CourseModel extends Equatable {
  const CourseModel({
    required this.id,
    required this.titleAr,
    required this.slug,
    required this.priceAmount,
    required this.currency,
    required this.status,
    required this.subject,
    required this.instructor,
    this.titleEn,
    this.descriptionAr,
    this.academicLevel,
    this.viewerEnrollment,
    this.sections = const [],
  });

  final String id;
  final String titleAr;
  final String? titleEn;
  final String slug;
  final String? descriptionAr;
  final String? academicLevel;
  final String priceAmount;
  final String currency;
  final String status;
  final SubjectModel subject;
  final InstructorSummaryModel instructor;
  final EnrollmentSummaryModel? viewerEnrollment;
  final List<CourseSectionModel> sections;

  bool get isEntitled => viewerEnrollment?.isActivelyEntitled ?? false;

  String localizedTitle({required bool isArabic}) =>
      isArabic ? titleAr : (titleEn?.isNotEmpty == true ? titleEn! : titleAr);

  factory CourseModel.fromJson(Map<String, dynamic> json) {
    EnrollmentSummaryModel? enrollment;
    if (json['viewerEnrollment'] is Map<String, dynamic>) {
      enrollment = EnrollmentSummaryModel.fromJson(json['viewerEnrollment'] as Map<String, dynamic>);
    } else if (json['enrollments'] is List && (json['enrollments'] as List).isNotEmpty) {
      enrollment = EnrollmentSummaryModel.fromJson(
        (json['enrollments'] as List).first as Map<String, dynamic>,
      );
    }

    return CourseModel(
      id: (json['id'] as String?) ?? '',
      titleAr: (json['titleAr'] as String?) ?? '',
      titleEn: json['titleEn'] as String?,
      slug: (json['slug'] as String?) ?? '',
      descriptionAr: json['descriptionAr'] as String?,
      academicLevel: json['academicLevel'] as String?,
      priceAmount: json['priceAmount']?.toString() ?? '0',
      currency: (json['currency'] as String?) ?? 'EGP',
      status: (json['status'] as String?) ?? 'PUBLISHED',
      subject: json['subject'] is Map<String, dynamic>
          ? SubjectModel.fromJson(json['subject'] as Map<String, dynamic>)
          : const SubjectModel(id: '', nameAr: '', slug: ''),
      instructor: json['instructor'] is Map<String, dynamic>
          ? InstructorSummaryModel.fromJson(json['instructor'] as Map<String, dynamic>)
          : const InstructorSummaryModel(id: '', displayNameAr: '', specializationAr: ''),
      viewerEnrollment: enrollment,
      sections: (json['sections'] as List<dynamic>?)
              ?.map((e) => CourseSectionModel.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
    );
  }

  @override
  List<Object?> get props => [id, titleAr, slug, priceAmount, viewerEnrollment, sections];
}

class CourseMaterialModel extends Equatable {
  const CourseMaterialModel({
    required this.id,
    required this.titleAr,
    required this.mimeType,
    required this.fileSizeBytes,
    required this.type,
    required this.allowDownload,
    this.titleEn,
  });

  final String id;
  final String titleAr;
  final String? titleEn;
  final String mimeType;
  final String fileSizeBytes;
  final String type;
  final bool allowDownload;

  factory CourseMaterialModel.fromJson(Map<String, dynamic> json) => CourseMaterialModel(
        id: (json['id'] as String?) ?? '',
        titleAr: (json['titleAr'] as String?) ?? '',
        titleEn: json['titleEn'] as String?,
        mimeType: (json['mimeType'] as String?) ?? 'application/pdf',
        fileSizeBytes: json['fileSizeBytes']?.toString() ?? '0',
        type: (json['type'] as String?) ?? 'PDF_NOTES',
        allowDownload: (json['allowDownload'] as bool?) ?? true,
      );

  @override
  List<Object?> get props => [id, titleAr, fileSizeBytes, allowDownload];
}

class LessonProgressModel extends Equatable {
  const LessonProgressModel({
    required this.lessonId,
    required this.lastPositionSeconds,
    required this.completionPercentage,
    this.completedAt,
    this.lessonTitleAr,
    this.courseId,
  });

  final String lessonId;
  final int lastPositionSeconds;
  final int completionPercentage;
  final DateTime? completedAt;
  final String? lessonTitleAr;
  final String? courseId;

  factory LessonProgressModel.fromJson(Map<String, dynamic> json) {
    final lesson = json['lesson'] as Map<String, dynamic>?;
    final section = lesson?['section'] as Map<String, dynamic>?;
    return LessonProgressModel(
      lessonId: (json['lessonId'] as String?) ?? (lesson?['id'] as String?) ?? '',
      lastPositionSeconds: (json['lastPositionSeconds'] as int?) ?? 0,
      completionPercentage: (json['completionPercentage'] as int?) ?? 0,
      completedAt: _parseDate(json['completedAt']),
      lessonTitleAr: lesson?['titleAr'] as String?,
      courseId: section?['courseId'] as String?,
    );
  }

  @override
  List<Object?> get props => [lessonId, lastPositionSeconds, completionPercentage];
}

class LessonDetailModel extends Equatable {
  const LessonDetailModel({
    required this.id,
    required this.courseId,
    required this.titleAr,
    required this.durationSeconds,
    required this.allowOfflineDownload,
    required this.materials,
    this.titleEn,
    this.descriptionAr,
    this.videoAssetStatus,
    this.progress,
  });

  final String id;
  final String courseId;
  final String titleAr;
  final String? titleEn;
  final String? descriptionAr;
  final int durationSeconds;
  final bool allowOfflineDownload;
  final String? videoAssetStatus;
  final List<CourseMaterialModel> materials;
  final LessonProgressModel? progress;

  factory LessonDetailModel.fromJson(Map<String, dynamic> json) {
    final section = json['section'] as Map<String, dynamic>?;
    final asset = json['videoAsset'] as Map<String, dynamic>?;
    return LessonDetailModel(
      id: (json['id'] as String?) ?? '',
      courseId: (section?['courseId'] as String?) ?? '',
      titleAr: (json['titleAr'] as String?) ?? '',
      titleEn: json['titleEn'] as String?,
      descriptionAr: json['descriptionAr'] as String?,
      durationSeconds: (json['durationSeconds'] as int?) ?? 0,
      allowOfflineDownload: (json['allowOfflineDownload'] as bool?) ?? true,
      videoAssetStatus: asset?['status'] as String?,
      materials: (json['materials'] as List<dynamic>?)
              ?.map((e) => CourseMaterialModel.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      progress: json['progress'] is Map<String, dynamic>
          ? LessonProgressModel.fromJson(json['progress'] as Map<String, dynamic>)
          : null,
    );
  }

  @override
  List<Object?> get props => [id, courseId, titleAr, materials, progress];
}

class NotificationModel extends Equatable {
  const NotificationModel({
    required this.id,
    required this.type,
    required this.titleAr,
    required this.bodyAr,
    required this.createdAt,
    this.titleEn,
    this.bodyEn,
    this.readAt,
  });

  final String id;
  final String type;
  final String titleAr;
  final String? titleEn;
  final String bodyAr;
  final String? bodyEn;
  final DateTime? readAt;
  final DateTime createdAt;

  bool get isUnread => readAt == null;

  factory NotificationModel.fromJson(Map<String, dynamic> json) => NotificationModel(
        id: (json['id'] as String?) ?? '',
        type: (json['type'] as String?) ?? 'SYSTEM_ANNOUNCEMENT',
        titleAr: (json['titleAr'] as String?) ?? '',
        titleEn: json['titleEn'] as String?,
        bodyAr: (json['bodyAr'] as String?) ?? '',
        bodyEn: json['bodyEn'] as String?,
        readAt: _parseDate(json['readAt']),
        createdAt: _parseDate(json['createdAt']) ?? DateTime.now(),
      );

  @override
  List<Object?> get props => [id, type, readAt, createdAt];
}

class OfflineLicenseModel extends Equatable {
  const OfflineLicenseModel({
    required this.id,
    required this.lessonId,
    required this.status,
    required this.expiresAt,
    this.lessonTitleAr,
  });

  final String id;
  final String lessonId;
  final String status;
  final DateTime expiresAt;
  final String? lessonTitleAr;

  factory OfflineLicenseModel.fromJson(Map<String, dynamic> json) {
    final lesson = json['lesson'] as Map<String, dynamic>?;
    return OfflineLicenseModel(
      id: (json['id'] as String?) ?? '',
      lessonId: (json['lessonId'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'ISSUED',
      expiresAt: _parseDate(json['expiresAt']) ?? DateTime.now(),
      lessonTitleAr: lesson?['titleAr'] as String?,
    );
  }

  @override
  List<Object?> get props => [id, lessonId, status, expiresAt];
}

class StudentOverviewModel extends Equatable {
  const StudentOverviewModel({
    required this.student,
    required this.activeCourses,
    required this.recentProgress,
    required this.unreadNotificationsCount,
    this.activeDevice,
  });

  final StudentUserModel student;
  final List<CourseModel> activeCourses;
  final List<LessonProgressModel> recentProgress;
  final int unreadNotificationsCount;
  final DeviceBindingSummary? activeDevice;

  factory StudentOverviewModel.fromJson(Map<String, dynamic> json) {
    final enrollments = (json['activeEnrollments'] as List<dynamic>?) ?? const [];
    final courses = <CourseModel>[];
    for (final raw in enrollments) {
      if (raw is Map<String, dynamic> && raw['course'] is Map<String, dynamic>) {
        final courseJson = Map<String, dynamic>.from(raw['course'] as Map<String, dynamic>);
        courseJson['viewerEnrollment'] = {
          'id': raw['id'],
          'courseId': raw['courseId'],
          'status': raw['status'],
          'expiresAt': raw['expiresAt'],
        };
        courses.add(CourseModel.fromJson(courseJson));
      }
    }

    return StudentOverviewModel(
      student: StudentUserModel.fromJson((json['student'] as Map<String, dynamic>?) ?? const {}),
      activeCourses: courses,
      recentProgress: (json['recentProgress'] as List<dynamic>?)
              ?.map((e) => LessonProgressModel.fromJson(e as Map<String, dynamic>))
              .toList() ??
          const [],
      unreadNotificationsCount: (json['unreadNotificationsCount'] as int?) ?? 0,
      activeDevice: json['activeDevice'] is Map<String, dynamic>
          ? DeviceBindingSummary.fromJson(json['activeDevice'] as Map<String, dynamic>)
          : null,
    );
  }

  @override
  List<Object?> get props => [student, activeCourses, recentProgress, unreadNotificationsCount];
}

DateTime? _parseDate(dynamic raw) {
  if (raw is String && raw.isNotEmpty) {
    return DateTime.tryParse(raw);
  }
  return null;
}
