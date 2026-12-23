import 'package:cupertino_ui/cupertino_ui.dart' show GlobalCupertinoLocalizations;
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:coursatak_mobile/core/config/app_config.dart';
import 'package:coursatak_mobile/core/networking/api_client.dart';
import 'package:coursatak_mobile/core/security/device_identity_service.dart';
import 'package:coursatak_mobile/core/storage/secure_storage_service.dart';
import 'package:coursatak_mobile/features/courses/presentation/course_details_screen.dart';
import 'package:coursatak_mobile/shared/models/domain_models.dart';
import 'package:coursatak_mobile/shared/services/learning_repository.dart';

import '../core/device_identity_and_api_test.dart';

class _StubCourseRepo extends LearningRepository {
  _StubCourseRepo(super.api, this.course);
  final CourseModel course;

  @override
  Future<CourseModel> fetchCourseDetail(String courseId) async => course;
}

Widget _wrapArabic(Widget child, CourseModel course) {
  final store = InMemorySecureStore();
  final storage = SecureStorageService(store);
  const cfg = AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null);
  final api = ApiClient(
    config: cfg,
    secureStorage: storage,
    deviceIdentity: DeviceIdentityService(
      secureStorage: storage,
      nativeBridge: FakeNativeBridge(),
      config: cfg,
    ),
  );

  return ProviderScope(
    overrides: [
      learningRepositoryProvider.overrideWithValue(_StubCourseRepo(api, course)),
    ],
    child: MaterialApp(
      locale: const Locale('ar'),
      supportedLocales: const [Locale('ar'), Locale('en')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: child,
    ),
  );
}

void main() {
  testWidgets('CourseDetailsScreen locks lessons and shows approval prompt when student is not enrolled',
      (tester) async {
    const lockedCourse = CourseModel(
      id: 'c-locked',
      titleAr: 'الكيمياء التحليلية المتقدمة',
      slug: 'analytical-2',
      priceAmount: '500.00',
      currency: 'EGP',
      status: 'PUBLISHED',
      subject: SubjectModel(id: 'sub-1', nameAr: 'الكيمياء', slug: 'chemistry'),
      instructor: InstructorSummaryModel(
        id: 'inst-2',
        displayNameAr: 'د. سارة حسن',
        specializationAr: 'الكيمياء التحليلية',
      ),
      viewerEnrollment: null,
      sections: [
        CourseSectionModel(
          id: 'sec-1',
          titleAr: 'الباب الأول: المعايرة',
          position: 0,
          lessons: [
            LessonSummaryModel(
              id: 'les-1',
              titleAr: 'المحاضرة الأولى',
              position: 0,
              durationSeconds: 1800,
              isPublished: true,
              allowOfflineDownload: true,
            ),
          ],
        ),
      ],
    );

    await tester.pumpWidget(_wrapArabic(const CourseDetailsScreen(courseId: 'c-locked'), lockedCourse));
    await tester.pumpAndSettle();

    expect(find.text('كورس مغلق — يتطلب تفعيل الاشتراك'), findsOneWidget);
    expect(find.text('طلب الاشتراك في الكورس'), findsOneWidget);
    expect(find.byIcon(Icons.lock_outline_rounded), findsOneWidget);
    expect(find.text('المذكرات وملفات PDF'), findsNothing);
  });

  testWidgets('CourseDetailsScreen unlocks lessons and PDF materials when enrollment is ACTIVE',
      (tester) async {
    const activeCourse = CourseModel(
      id: 'c-active',
      titleAr: 'الكيمياء العضوية ١',
      slug: 'organic-1',
      priceAmount: '450.00',
      currency: 'EGP',
      status: 'PUBLISHED',
      subject: SubjectModel(id: 'sub-1', nameAr: 'الكيمياء', slug: 'chemistry'),
      instructor: InstructorSummaryModel(
        id: 'inst-1',
        displayNameAr: 'د. كريم محمود',
        specializationAr: 'الكيمياء العضوية',
      ),
      viewerEnrollment: EnrollmentSummaryModel(id: 'en-1', status: 'ACTIVE'),
      sections: [
        CourseSectionModel(
          id: 'sec-1',
          titleAr: 'الباب الأول: الألكانات',
          position: 0,
          lessons: [
            LessonSummaryModel(
              id: 'les-1',
              titleAr: 'تسمية الألكانات',
              position: 0,
              durationSeconds: 1200,
              isPublished: true,
              allowOfflineDownload: true,
            ),
          ],
        ),
      ],
    );

    await tester.pumpWidget(_wrapArabic(const CourseDetailsScreen(courseId: 'c-active'), activeCourse));
    await tester.pumpAndSettle();

    expect(find.text('اشتراك مفعل'), findsOneWidget);
    expect(find.text('المذكرات وملفات PDF'), findsOneWidget);
    expect(find.byIcon(Icons.play_circle_outline_rounded), findsOneWidget);
  });
}
