import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'package:coursatak_mobile/app.dart';
import 'package:coursatak_mobile/core/config/app_config.dart';
import 'package:coursatak_mobile/core/networking/api_client.dart';
import 'package:coursatak_mobile/core/networking/api_exception.dart';
import 'package:coursatak_mobile/core/security/device_identity_service.dart';
import 'package:coursatak_mobile/core/storage/secure_storage_service.dart';
import 'package:coursatak_mobile/features/authentication/data/auth_repository.dart';
import 'package:coursatak_mobile/shared/models/domain_models.dart';
import 'package:coursatak_mobile/shared/services/core_providers.dart';
import 'package:coursatak_mobile/shared/services/learning_repository.dart';

import '../core/device_identity_and_api_test.dart';

class FakeAuthRepository extends AuthRepository {
  FakeAuthRepository({
    required super.apiClient,
    required super.secureStorage,
    required super.deviceIdentity,
    this.loginError,
    this.activeUser,
  });

  ApiException? loginError;
  StudentUserModel? activeUser;

  @override
  Future<bool> hasStoredTokens() async => false;

  @override
  Future<StudentUserModel> registerStudent({
    required String fullName,
    required String phone,
    String? email,
    required String password,
    required String university,
    String? faculty,
    required String academicYear,
  }) async {
    return StudentUserModel(
      id: 'stu-new-1',
      fullName: fullName,
      phone: phone,
      status: 'PENDING',
      roles: const ['STUDENT'],
      studentProfile: StudentProfileModel(
        studentCode: 'STU-100200',
        university: university,
        academicYear: academicYear,
      ),
    );
  }

  @override
  Future<LoginResult> loginStudent({
    required String identifier,
    required String password,
  }) async {
    if (loginError != null) {
      throw loginError!;
    }
    final user = activeUser ??
        const StudentUserModel(
          id: 'stu-active-1',
          fullName: 'أحمد الكيميائي',
          phone: '+201012345678',
          status: 'ACTIVE',
          roles: ['STUDENT'],
          studentProfile: StudentProfileModel(
            studentCode: 'STU-000123',
            university: 'جامعة القاهرة',
            academicYear: 'الفرقة الثانية',
          ),
        );
    return LoginResult(
      accessToken: 'jwt-valid',
      refreshToken: 'ref-valid',
      user: user,
    );
  }
}

class FakeLearningRepository extends LearningRepository {
  FakeLearningRepository(super.api);

  @override
  Future<StudentOverviewModel> fetchHomeOverview() async => const StudentOverviewModel(
        student: StudentUserModel(
          id: 'stu-active-1',
          fullName: 'أحمد الكيميائي',
          phone: '+201012345678',
          status: 'ACTIVE',
          roles: ['STUDENT'],
          studentProfile: StudentProfileModel(
            studentCode: 'STU-000123',
            university: 'جامعة القاهرة',
            academicYear: 'الفرقة الثانية',
          ),
        ),
        activeCourses: [
          CourseModel(
            id: 'course-chem-1',
            titleAr: 'الكيمياء العضوية ١',
            slug: 'organic-chem-1',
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
          ),
        ],
        recentProgress: [],
        unreadNotificationsCount: 2,
      );

  @override
  Future<List<SubjectModel>> fetchSubjects() async => const [
        SubjectModel(id: 'sub-1', nameAr: 'الكيمياء', slug: 'chemistry'),
        SubjectModel(id: 'sub-2', nameAr: 'الفيزياء', slug: 'physics'),
      ];

  @override
  Future<List<InstructorSummaryModel>> fetchInstructors() async => const [
        InstructorSummaryModel(
          id: 'inst-1',
          displayNameAr: 'د. كريم محمود',
          specializationAr: 'الكيمياء العضوية',
        ),
      ];
}

Future<ProviderScope> _buildTestApp({
  ApiException? loginError,
}) async {
  SharedPreferences.setMockInitialValues({'coursatak_onboarding_seen': true});
  final prefs = await SharedPreferences.getInstance();
  final store = InMemorySecureStore();
  final secureStorage = SecureStorageService(store);
  const config = AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null);
  final deviceService = DeviceIdentityService(
    secureStorage: secureStorage,
    nativeBridge: FakeNativeBridge(),
    config: config,
  );
  final apiClient = ApiClient(
    config: config,
    secureStorage: secureStorage,
    deviceIdentity: deviceService,
  );
  final fakeAuth = FakeAuthRepository(
    apiClient: apiClient,
    secureStorage: secureStorage,
    deviceIdentity: deviceService,
    loginError: loginError,
  );

  return ProviderScope(
    overrides: [
      sharedPreferencesProvider.overrideWithValue(prefs),
      secureKeyValueStoreProvider.overrideWithValue(store),
      nativeDeviceBridgeProvider.overrideWithValue(FakeNativeBridge()),
      apiClientProvider.overrideWithValue(apiClient),
      authRepositoryProvider.overrideWithValue(fakeAuth),
      learningRepositoryProvider.overrideWithValue(FakeLearningRepository(apiClient)),
    ],
    child: const CoursatakStudentApp(),
  );
}

void main() {
  testWidgets('defaults to Arabic RTL and routes PENDING account login to PendingApprovalScreen',
      (tester) async {
    final app = await _buildTestApp(
      loginError: const ApiException(
        code: ApiErrorCodes.authAccountPending,
        message: 'Account pending',
        messageAr: 'حسابك قيد المراجعة بانتظار موافقة الإدارة.',
      ),
    );
    await tester.pumpWidget(app);
    await tester.pumpAndSettle();

    // Verify Arabic RTL layout direction
    final dir = Directionality.of(tester.element(find.byType(Scaffold).first));
    expect(dir, equals(TextDirection.rtl));
    expect(find.text('تسجيل الدخول'), findsWidgets);

    // Attempt login as PENDING student -> lands on PendingApprovalScreen
    await tester.enterText(find.byType(TextFormField).at(0), '+201012345678');
    await tester.enterText(find.byType(TextFormField).at(1), 'ChemPass!2026');
    await tester.tap(find.widgetWithText(FilledButton, 'تسجيل الدخول'));
    await tester.pumpAndSettle();

    expect(find.text('حسابك قيد المراجعة الإدارية'), findsOneWidget);
    expect(find.text('بانتظار الموافقة'), findsOneWidget);
  });

  testWidgets('routes DEVICE_UNRECOGNIZED_HOLD cleanly to Arabic SecurityStatusScreen',
      (tester) async {
    final app = await _buildTestApp(
      loginError: const ApiException(
        code: ApiErrorCodes.deviceUnrecognizedHold,
        message: 'Device blocked',
        messageAr: 'تم إيقاف تسجيل الدخول لأن هذا الجهاز غير مرتبط بحسابك.',
      ),
    );
    await tester.pumpWidget(app);
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextFormField).at(0), '+201012345678');
    await tester.enterText(find.byType(TextFormField).at(1), 'ChemPass!2026');
    await tester.tap(find.widgetWithText(FilledButton, 'تسجيل الدخول'));
    await tester.pumpAndSettle();

    expect(find.text('تم إيقاف الدخول من جهاز جديد بانتظار مراجعة الإدارة'), findsOneWidget);
    expect(find.text(ApiErrorCodes.deviceUnrecognizedHold), findsOneWidget);
  });

  testWidgets('allows ACTIVE approved student into Arabic HomeScreen with Chemistry course',
      (tester) async {
    final app = await _buildTestApp();
    await tester.pumpWidget(app);
    await tester.pumpAndSettle();

    await tester.enterText(find.byType(TextFormField).at(0), '+201012345678');
    await tester.enterText(find.byType(TextFormField).at(1), 'ChemPass!2026');
    await tester.tap(find.widgetWithText(FilledButton, 'تسجيل الدخول'));
    await tester.pumpAndSettle();

    expect(find.textContaining('أحمد الكيميائي'), findsOneWidget);
    expect(find.text('الكيمياء العضوية ١'), findsOneWidget);
    expect(find.text('الكيمياء'), findsWidgets);
    await tester.scrollUntilVisible(
      find.text('الفيزياء'),
      200,
      scrollable: find.byType(Scrollable).first,
    );
    expect(find.text('الفيزياء'), findsOneWidget);
  });

  testWidgets('student registration creates PENDING account and routes to PendingApprovalScreen',
      (tester) async {
    final app = await _buildTestApp();
    await tester.pumpWidget(app);
    await tester.pumpAndSettle();

    // Navigate from Login to Registration screen
    await tester.tap(find.text('ليس لديك حساب؟ سجل الآن'));
    await tester.pumpAndSettle();
    expect(find.text('إنشاء حساب طالب جديد'), findsWidgets);

    final fields = find.byType(TextFormField);
    await tester.enterText(fields.at(0), 'محمود سعيد');
    await tester.enterText(fields.at(1), '+201055556666');
    await tester.enterText(fields.at(3), 'StrongPass!2026');
    await tester.enterText(fields.at(4), 'جامعة الإسكندرية');
    await tester.enterText(fields.at(6), 'الفرقة الثالثة');

    await tester.ensureVisible(find.widgetWithText(FilledButton, 'إنشاء حساب طالب جديد'));
    await tester.tap(find.widgetWithText(FilledButton, 'إنشاء حساب طالب جديد'));
    await tester.pumpAndSettle();

    expect(find.text('حسابك قيد المراجعة الإدارية'), findsOneWidget);
    expect(find.text('STU-100200 • +201055556666'), findsOneWidget);
  });
}
