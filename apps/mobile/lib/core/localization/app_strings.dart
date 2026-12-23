import 'package:material_ui/material_ui.dart';

/// Native Arabic-first localization dictionary with full English fallback support.
class AppStrings {
  const AppStrings({required this.isArabic});

  final bool isArabic;

  static AppStrings of(BuildContext context) {
    final code = Localizations.localeOf(context).languageCode;
    return AppStrings(isArabic: code != 'en');
  }

  String get appName => isArabic ? 'كورساتك' : 'Coursatak';
  String get appTagline => isArabic
      ? 'منصة التعليم الجامعي المحمي — الكيمياء والتخصصات العلمية'
      : 'Protected University Learning — Chemistry & Multi-Subject';

  // Onboarding
  String get skip => isArabic ? 'تخطي' : 'Skip';
  String get next => isArabic ? 'التالي' : 'Next';
  String get getStarted => isArabic ? 'ابدأ رحلتك التعليمية' : 'Get Started';

  // Auth & Registration
  String get loginTitle => isArabic ? 'تسجيل الدخول' : 'Sign In';
  String get loginSubtitle => isArabic
      ? 'ادخل إلى حسابك الجامعي لمتابعة محاضراتك ومذكراتك'
      : 'Sign in to access your university lectures and notes';
  String get registerTitle => isArabic ? 'إنشاء حساب طالب جديد' : 'Student Registration';
  String get registerSubtitle => isArabic
      ? 'سجل بياناتك الجامعية ثم انتظر تفعيل الحساب من الإدارة'
      : 'Create your student account for administrative verification';
  String get fullName => isArabic ? 'الاسم الكامل' : 'Full Name';
  String get phone => isArabic ? 'رقم الهاتف (مثال: +2010...)' : 'Phone (+2010...)';
  String get emailOptional => isArabic ? 'البريد الإلكتروني (اختياري)' : 'Email (Optional)';
  String get identifier => isArabic ? 'رقم الهاتف أو البريد الإلكتروني' : 'Phone or Email';
  String get password => isArabic ? 'كلمة المرور' : 'Password';
  String get university => isArabic ? 'الجامعة' : 'University';
  String get faculty => isArabic ? 'الكلية (اختياري)' : 'Faculty (Optional)';
  String get academicYear => isArabic ? 'الفرقة الدراسية' : 'Academic Year';
  String get forgotPassword => isArabic ? 'نسيت كلمة المرور؟' : 'Forgot password?';
  String get noAccount => isArabic ? 'ليس لديك حساب؟ سجل الآن' : 'New student? Create account';
  String get haveAccount => isArabic ? 'لديك حساب بالفعل؟ تسجيل الدخول' : 'Already registered? Sign in';
  String get logout => isArabic ? 'تسجيل الخروج' : 'Sign Out';

  // Pending Approval & Security Status
  String get pendingTitle => isArabic ? 'حسابك قيد المراجعة الإدارية' : 'Account Pending Approval';
  String get pendingDescription => isArabic
      ? 'تم استلام تسجيلك بنجاح. يلزم تأكيد الدفع وموافقة الإدارة قبل فتح الكورسات. لا تُفتح الكورسات تلقائياً إلا بعد التخصيص اليدوي من الإدارة.'
      : 'Your registration was received. Administrative verification and manual payment confirmation are required before accessing protected courses.';
  String get submitPaymentRef => isArabic ? 'إرسال رقم مرجع الدفع' : 'Submit Payment Reference';
  String get checkStatusAgain => isArabic ? 'التحقق من حالة الحساب الآن' : 'Refresh Account Status';
  String get securityBlockedTitle => isArabic ? 'تنبيه حماية الحساب والجهاز' : 'Account & Device Security Notice';
  String get backToLogin => isArabic ? 'العودة لتسجيل الدخول' : 'Back to Sign In';

  // Bottom Navigation & Tabs
  String get navHome => isArabic ? 'الرئيسية' : 'Home';
  String get navCatalog => isArabic ? 'الكورسات' : 'Courses';
  String get navDownloads => isArabic ? 'التحميلات' : 'Downloads';
  String get navProfile => isArabic ? 'حسابي' : 'Profile';

  // Home & Discovery
  String get welcomeBack => isArabic ? 'أهلاً بك،' : 'Welcome back,';
  String get myActiveCourses => isArabic ? 'كورساتي المفعلة' : 'My Active Courses';
  String get continueLearning => isArabic ? 'أكمل من حيث توقفت' : 'Continue Learning';
  String get browseSubjects => isArabic ? 'التخصصات والمواد' : 'Subjects';
  String get featuredInstructors => isArabic ? 'نخبة المحاضرين' : 'Featured Instructors';
  String get offlineShortcut => isArabic ? 'المحاضرات المحفوظة دون إنترنت' : 'Offline Downloads';
  String get searchCourses => isArabic ? 'ابحث عن كورس أو مادة...' : 'Search courses or subjects...';
  String get allSubjects => isArabic ? 'كل المواد' : 'All Subjects';
  String get allInstructors => isArabic ? 'كل المحاضرين' : 'All Instructors';

  // Course & Enrollment States
  String get courseLocked => isArabic ? 'كورس مغلق — يتطلب تفعيل الاشتراك' : 'Locked — Approval Required';
  String get enrollmentPending => isArabic ? 'طلب الاشتراك قيد مراجعة الإدارة' : 'Enrollment Pending Review';
  String get enrollmentActive => isArabic ? 'اشتراك مفعل' : 'Active Enrollment';
  String get enrollmentExpired => isArabic ? 'انتهت صلاحية الاشتراك' : 'Enrollment Expired';
  String get enrollmentRevoked => isArabic ? 'تم إلغاء الاشتراك' : 'Enrollment Revoked';
  String get requestEnrollment => isArabic ? 'طلب الاشتراك في الكورس' : 'Request Course Enrollment';
  String get sectionsTitle => isArabic ? 'أبواب ومحاضرات الكورس' : 'Course Sections & Lessons';
  String get pdfMaterials => isArabic ? 'المذكرات وملفات PDF' : 'PDF Study Notes';
  String get watchProtected => isArabic ? 'تشغيل المحاضرة المحمية' : 'Open Protected Video';
  String get downloadOffline => isArabic ? 'تحميل مشفر (المرحلة 4)' : 'Encrypted Download (Phase 4)';

  // Profile, Notifications & Settings
  String get notificationsTitle => isArabic ? 'الإشعارات' : 'Notifications';
  String get markAllRead => isArabic ? 'تحديد الكل كمقروء' : 'Mark all read';
  String get settingsTitle => isArabic ? 'الإعدادات' : 'Settings';
  String get deviceSecurityStatus => isArabic ? 'حالة ارتباط الجهاز' : 'Bound Device Status';
  String get accountStatus => isArabic ? 'حالة الحساب' : 'Account Status';
  String get themeMode => isArabic ? 'مظهر التطبيق' : 'Appearance';
  String get language => isArabic ? 'لغة التطبيق' : 'Language';
  String get retry => isArabic ? 'إعادة المحاولة' : 'Retry';
  String get save => isArabic ? 'حفظ' : 'Save';
  String get emptyState => isArabic ? 'لا توجد بيانات متاحة حالياً' : 'Nothing here yet';

  String statusLabel(String status) {
    const arMap = {
      'PENDING': 'بانتظار الموافقة',
      'ACTIVE': 'نشط ومفعل',
      'SUSPENDED': 'موقوف مؤقتاً',
      'BANNED': 'محظور نهائياً',
      'REJECTED': 'مرفوض',
      'EXPIRED': 'منتهي الصلاحية',
      'REVOKED': 'ملغي',
      'BLOCKED': 'محظور',
      'ISSUED': 'مرخص للتحميل',
      'DOWNLOADED': 'محمل مشفر',
      'REVOCATION_PENDING': 'قيد الإلغاء',
      'VERIFIED_STRONG': 'موثق بسلامة قوية',
      'VERIFIED_BASIC': 'موثق أساسياً',
      'UNVERIFIED': 'غير موثق',
    };
    const enMap = {
      'PENDING': 'Pending',
      'ACTIVE': 'Active',
      'SUSPENDED': 'Suspended',
      'BANNED': 'Banned',
      'REJECTED': 'Rejected',
      'EXPIRED': 'Expired',
      'REVOKED': 'Revoked',
      'BLOCKED': 'Blocked',
      'ISSUED': 'Issued',
      'DOWNLOADED': 'Downloaded',
      'REVOCATION_PENDING': 'Revoking',
      'VERIFIED_STRONG': 'Strong Attestation',
      'VERIFIED_BASIC': 'Basic Attestation',
      'UNVERIFIED': 'Unverified',
    };
    return (isArabic ? arMap[status] : enMap[status]) ?? status;
  }
}
