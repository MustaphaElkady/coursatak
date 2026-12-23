import { ApiErrorCode } from '@coursatak/api-contracts';

export interface BilingualMessage {
  en: string;
  ar: string;
}

export const ERROR_MESSAGES: Record<ApiErrorCode, BilingualMessage> = {
  [ApiErrorCode.VALIDATION_FAILED]: {
    en: 'Request validation failed.',
    ar: 'البيانات المدخلة غير صالحة.',
  },
  [ApiErrorCode.INTERNAL_SERVER_ERROR]: {
    en: 'An unexpected internal error occurred.',
    ar: 'حدث خطأ داخلي غير متوقع.',
  },
  [ApiErrorCode.AUTH_INVALID_CREDENTIALS]: {
    en: 'Invalid login credentials.',
    ar: 'بيانات تسجيل الدخول غير صحيحة.',
  },
  [ApiErrorCode.AUTH_TOKEN_INVALID]: {
    en: 'Authentication token is invalid or revoked.',
    ar: 'رمز المصادقة غير صالح أو تم إلغاؤه.',
  },
  [ApiErrorCode.AUTH_TOKEN_EXPIRED]: {
    en: 'Authentication session has expired.',
    ar: 'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.',
  },
  [ApiErrorCode.AUTH_REFRESH_REUSE_DETECTED]: {
    en: 'Refresh token reuse detected. All sessions in this family were revoked.',
    ar: 'تم رصد إعادة استخدام غير مصرح بها لرمز التحديث. تم إنهاء الجلسة لحماية حسابك.',
  },
  [ApiErrorCode.AUTH_ACCOUNT_PENDING]: {
    en: 'Your account is pending administrative approval.',
    ar: 'حسابك قيد المراجعة بانتظار موافقة الإدارة وتأكيد الاشتراك.',
  },
  [ApiErrorCode.AUTH_ACCOUNT_REJECTED]: {
    en: 'Your account registration was rejected.',
    ar: 'تم رفض طلب تسجيل حسابك من قبل الإدارة.',
  },
  [ApiErrorCode.AUTH_ACCOUNT_SUSPENDED]: {
    en: 'Your account is currently suspended.',
    ar: 'حسابك موقوف مؤقتاً. يرجى التواصل مع الدعم الفني.',
  },
  [ApiErrorCode.AUTH_ACCOUNT_BANNED]: {
    en: 'Your account has been permanently banned.',
    ar: 'تم حظر حسابك بشكل دائم بسبب مخالفة سياسات الأمان.',
  },
  [ApiErrorCode.AUTH_FORBIDDEN_ROLE]: {
    en: 'You do not have the required role to perform this action.',
    ar: 'ليس لديك الصلاحية المطلوبة لتنفيذ هذا الإجراء.',
  },
  [ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP]: {
    en: 'You do not own or have delegated access to this resource.',
    ar: 'لا يمكنك الوصول إلى موارد لا تقع ضمن صلاحياتك.',
  },
  [ApiErrorCode.AUTH_RESET_TOKEN_INVALID]: {
    en: 'Password reset token is invalid or expired.',
    ar: 'رمز إعادة تعيين كلمة المرور غير صالح أو منتهي الصلاحية.',
  },
  [ApiErrorCode.DEVICE_CONTEXT_REQUIRED]: {
    en: 'Verified mobile device metadata is required for student access.',
    ar: 'بيانات الجهاز الموثقة مطلوبة لتسجيل دخول الطالب.',
  },
  [ApiErrorCode.DEVICE_NOT_BOUND]: {
    en: 'No active device binding found for this installation.',
    ar: 'لا يوجد ارتباط جهاز نشط لهذا التثبيت.',
  },
  [ApiErrorCode.DEVICE_CHALLENGE_INVALID]: {
    en: 'Device verification challenge is invalid or expired.',
    ar: 'رمز التحقق من الجهاز غير صالح أو منتهي الصلاحية.',
  },
  [ApiErrorCode.DEVICE_SIGNATURE_INVALID]: {
    en: 'Device cryptographic signature verification failed.',
    ar: 'فشل التحقق التشفيري من هوية الجهاز.',
  },
  [ApiErrorCode.DEVICE_ATTESTATION_FAILED]: {
    en: 'Device platform integrity attestation failed.',
    ar: 'فشل التحقق من سلامة الجهاز ونظام التشغيل.',
  },
  [ApiErrorCode.DEVICE_UNRECOGNIZED_HOLD]: {
    en: 'Login blocked because this installation is not bound to your account. An administrator has been notified.',
    ar: 'تم إيقاف تسجيل الدخول لأن هذا الجهاز غير مرتبط بحسابك. تم إشعار الإدارة للمراجعة.',
  },
  [ApiErrorCode.DEVICE_AUTO_BANNED]: {
    en: 'Account automatically banned due to an unrecognized device under strict security policy.',
    ar: 'تم حظر الحساب تلقائياً بسبب محاولة الدخول من جهاز غير مصرح به وفقاً لسياسة الأمان الصارمة.',
  },
  [ApiErrorCode.DEVICE_REVOKED]: {
    en: 'This device binding has been revoked.',
    ar: 'تم إلغاء ارتباط هذا الجهاز بحسابك.',
  },
  [ApiErrorCode.DEVICE_BLOCKED]: {
    en: 'This device binding is blocked.',
    ar: 'هذا الجهاز محظور من الوصول إلى المنصة.',
  },
  [ApiErrorCode.ENROLLMENT_REQUIRED]: {
    en: 'You are not enrolled in this course.',
    ar: 'أنت غير مشترك في هذه المادة الدراسية.',
  },
  [ApiErrorCode.ENROLLMENT_PENDING]: {
    en: 'Your course enrollment is awaiting administrative approval.',
    ar: 'اشتراكك في هذا الكورس بانتظار موافقة الإدارة.',
  },
  [ApiErrorCode.ENROLLMENT_EXPIRED]: {
    en: 'Your course enrollment has expired.',
    ar: 'انتهت صلاحية اشتراكك في هذا الكورس.',
  },
  [ApiErrorCode.ENROLLMENT_REVOKED]: {
    en: 'Your course enrollment has been revoked.',
    ar: 'تم إلغاء اشتراكك في هذا الكورس.',
  },
  [ApiErrorCode.ENROLLMENT_REJECTED]: {
    en: 'Your course enrollment request was rejected.',
    ar: 'تم رفض طلب الاشتراك في هذا الكورس.',
  },
  [ApiErrorCode.VIDEO_ASSET_NOT_READY]: {
    en: 'This lecture video is not yet ready for playback.',
    ar: 'فيديو المحاضرة غير جاهز للتشغيل حالياً.',
  },
  [ApiErrorCode.VIDEO_PLAYBACK_BLOCKED_OPEN_ALERT]: {
    en: 'Video authorization is temporarily blocked due to an unresolved security alert on your account.',
    ar: 'تم إيقاف تشغيل الفيديو مؤقتاً لوجود تنبيه أمني مفتوح على حسابك بانتظار مراجعة الإدارة.',
  },
  [ApiErrorCode.VIDEO_SESSION_INVALID]: {
    en: 'Playback session is invalid or terminated.',
    ar: 'جلسة تشغيل الفيديو غير صالحة أو تم إنهاؤها.',
  },
  [ApiErrorCode.DRM_PROVIDER_UNAVAILABLE]: {
    en: 'Video DRM service is temporarily unavailable. Please try again shortly.',
    ar: 'خدمة حماية وتشغيل الفيديو غير متاحة مؤقتاً. يرجى المحاولة بعد قليل.',
  },
  [ApiErrorCode.OFFLINE_DOWNLOAD_DISABLED]: {
    en: 'Offline download is disabled for this lesson.',
    ar: 'التحميل للمشاهدة بدون إنترنت غير متاح لهذه المحاضرة.',
  },
  [ApiErrorCode.OFFLINE_LICENSE_REVOKED]: {
    en: 'Offline DRM license has been revoked.',
    ar: 'تم إلغاء ترخيص المشاهدة بدون إنترنت لهذه المحاضرة.',
  },
  [ApiErrorCode.OFFLINE_LICENSE_EXPIRED]: {
    en: 'Offline DRM license has expired. Reconnect to renew.',
    ar: 'انتهت صلاحية ترخيص المشاهدة بدون إنترنت. يرجى الاتصال بالإنترنت للتجديد.',
  },
  [ApiErrorCode.RESOURCE_NOT_FOUND]: {
    en: 'Requested resource was not found.',
    ar: 'العنصر المطلوب غير موجود.',
  },
  [ApiErrorCode.CONFLICT_DUPLICATE_PHONE]: {
    en: 'An active account with this phone number already exists.',
    ar: 'يوجد حساب مسجل بالفعل بنفس رقم الهاتف.',
  },
  [ApiErrorCode.CONFLICT_DUPLICATE_EMAIL]: {
    en: 'An active account with this email address already exists.',
    ar: 'يوجد حساب مسجل بالفعل بنفس البريد الإلكتروني.',
  },
  [ApiErrorCode.CONFLICT_ACTIVE_ENROLLMENT_EXISTS]: {
    en: 'Student already has a pending or active enrollment for this course.',
    ar: 'لدى الطالب اشتراك نشط أو قيد المراجعة بالفعل في هذا الكورس.',
  },
  [ApiErrorCode.CONFLICT_ALERT_ALREADY_RESOLVED]: {
    en: 'This security alert has already been resolved.',
    ar: 'تمت معالجة هذا التنبيه الأمني بالفعل.',
  },
  [ApiErrorCode.CONFLICT_RESOURCE]: {
    en: 'Resource conflict detected.',
    ar: 'يوجد تعارض في البيانات المطلوبة.',
  },
  [ApiErrorCode.RATE_LIMIT_EXCEEDED]: {
    en: 'Too many requests. Please try again later.',
    ar: 'تم تجاوز الحد المسموح من المحاولات. يرجى المحاولة لاحقاً.',
  },
};

export function getErrorMessage(code: ApiErrorCode): BilingualMessage {
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES[ApiErrorCode.INTERNAL_SERVER_ERROR];
}
