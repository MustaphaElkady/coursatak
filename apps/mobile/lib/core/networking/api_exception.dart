import 'package:dio/dio.dart';

class ApiErrorCodes {
  static const authInvalidCredentials = 'AUTH_INVALID_CREDENTIALS';
  static const authTokenInvalid = 'AUTH_TOKEN_INVALID';
  static const authTokenExpired = 'AUTH_TOKEN_EXPIRED';
  static const authRefreshReuse = 'AUTH_REFRESH_REUSE_DETECTED';
  static const authAccountPending = 'AUTH_ACCOUNT_PENDING';
  static const authAccountRejected = 'AUTH_ACCOUNT_REJECTED';
  static const authAccountSuspended = 'AUTH_ACCOUNT_SUSPENDED';
  static const authAccountBanned = 'AUTH_ACCOUNT_BANNED';

  static const deviceNotBound = 'DEVICE_NOT_BOUND';
  static const deviceSignatureInvalid = 'DEVICE_SIGNATURE_INVALID';
  static const deviceAttestationFailed = 'DEVICE_ATTESTATION_FAILED';
  static const deviceUnrecognizedHold = 'DEVICE_UNRECOGNIZED_HOLD';
  static const deviceAutoBanned = 'DEVICE_AUTO_BANNED';
  static const deviceRevoked = 'DEVICE_REVOKED';
  static const deviceBlocked = 'DEVICE_BLOCKED';

  static const enrollmentRequired = 'ENROLLMENT_REQUIRED';
  static const enrollmentPending = 'ENROLLMENT_PENDING';
  static const enrollmentExpired = 'ENROLLMENT_EXPIRED';
  static const enrollmentRevoked = 'ENROLLMENT_REVOKED';
  static const enrollmentRejected = 'ENROLLMENT_REJECTED';

  static const videoAssetNotReady = 'VIDEO_ASSET_NOT_READY';
  static const videoPlaybackBlockedOpenAlert = 'VIDEO_PLAYBACK_BLOCKED_OPEN_ALERT';
  static const videoSessionInvalid = 'VIDEO_SESSION_INVALID';
  static const drmProviderUnavailable = 'DRM_PROVIDER_UNAVAILABLE';
  static const offlineDownloadDisabled = 'OFFLINE_DOWNLOAD_DISABLED';
  static const offlineLicenseRevoked = 'OFFLINE_LICENSE_REVOKED';
  static const offlineLicenseExpired = 'OFFLINE_LICENSE_EXPIRED';
  static const networkError = 'NETWORK_ERROR';
  static const unknownError = 'INTERNAL_SERVER_ERROR';
}

class ApiException implements Exception {
  const ApiException({
    required this.code,
    required this.message,
    required this.messageAr,
    this.statusCode,
    this.details,
  });

  final String code;
  final String message;
  final String messageAr;
  final int? statusCode;
  final Map<String, dynamic>? details;

  String localizedMessage({required bool isArabic}) =>
      isArabic ? (messageAr.isNotEmpty ? messageAr : message) : message;

  bool get isAccountPending => code == ApiErrorCodes.authAccountPending;

  bool get isAccountBlocked =>
      code == ApiErrorCodes.authAccountBanned ||
      code == ApiErrorCodes.authAccountSuspended ||
      code == ApiErrorCodes.authAccountRejected;

  bool get isDeviceSecurityBlock =>
      code == ApiErrorCodes.deviceUnrecognizedHold ||
      code == ApiErrorCodes.deviceAutoBanned ||
      code == ApiErrorCodes.deviceRevoked ||
      code == ApiErrorCodes.deviceBlocked ||
      code == ApiErrorCodes.deviceNotBound ||
      code == ApiErrorCodes.deviceAttestationFailed ||
      code == ApiErrorCodes.deviceSignatureInvalid;

  bool get isEnrollmentBlocked =>
      code == ApiErrorCodes.enrollmentRequired ||
      code == ApiErrorCodes.enrollmentPending ||
      code == ApiErrorCodes.enrollmentExpired ||
      code == ApiErrorCodes.enrollmentRevoked ||
      code == ApiErrorCodes.enrollmentRejected;

  factory ApiException.fromDioError(DioException err) {
    final data = err.response?.data;
    final status = err.response?.statusCode;

    if (data is Map<String, dynamic>) {
      final errObj = data['error'];
      if (errObj is Map<String, dynamic>) {
        return ApiException(
          code: (errObj['code'] as String?) ?? ApiErrorCodes.unknownError,
          message: (errObj['message'] as String?) ?? 'Request failed',
          messageAr: (errObj['messageAr'] as String?) ??
              (errObj['message'] as String?) ??
              'تعذر إتمام الطلب حالياً.',
          statusCode: status,
          details: errObj['details'] is Map<String, dynamic>
              ? errObj['details'] as Map<String, dynamic>
              : null,
        );
      }
    }

    if (err.type == DioExceptionType.connectionError ||
        err.type == DioExceptionType.connectionTimeout ||
        err.type == DioExceptionType.receiveTimeout) {
      return const ApiException(
        code: ApiErrorCodes.networkError,
        message: 'Unable to reach the server. Check your internet connection.',
        messageAr: 'تعذر الاتصال بالخادم. يرجى التحقق من اتصالك بالإنترنت.',
      );
    }

    return ApiException(
      code: ApiErrorCodes.unknownError,
      message: err.message ?? 'Unexpected server error.',
      messageAr: 'حدث خطأ غير متوقع. يرجى المحاولة لاحقاً.',
      statusCode: status,
    );
  }

  @override
  String toString() => 'ApiException($code, status=$statusCode): $message';
}
