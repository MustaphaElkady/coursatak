import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/networking/api_client.dart';
import '../../../core/security/device_identity_service.dart';
import '../../../core/storage/secure_storage_service.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/core_providers.dart';

class LoginResult {
  const LoginResult({
    required this.accessToken,
    required this.refreshToken,
    required this.user,
    this.deviceBinding,
  });

  final String accessToken;
  final String refreshToken;
  final StudentUserModel user;
  final DeviceBindingSummary? deviceBinding;
}

class AuthRepository {
  AuthRepository({
    required ApiClient apiClient,
    required SecureStorageService secureStorage,
    required DeviceIdentityService deviceIdentity,
  })  : _api = apiClient,
        _secureStorage = secureStorage,
        _deviceIdentity = deviceIdentity;

  final ApiClient _api;
  final SecureStorageService _secureStorage;
  final DeviceIdentityService _deviceIdentity;

  Future<StudentUserModel> registerStudent({
    required String fullName,
    required String phone,
    String? email,
    required String password,
    required String university,
    String? faculty,
    required String academicYear,
  }) async {
    return _api.post<StudentUserModel>(
      '/auth/students/register',
      data: {
        'fullName': fullName.trim(),
        'phone': _normalizePhone(phone),
        if (email != null && email.trim().isNotEmpty) 'email': email.trim(),
        'password': password,
        'university': university.trim(),
        if (faculty != null && faculty.trim().isNotEmpty) 'faculty': faculty.trim(),
        'academicYear': academicYear.trim(),
      },
      parser: (json) {
        final map = json as Map<String, dynamic>;
        return StudentUserModel.fromJson(map['user'] as Map<String, dynamic>);
      },
    );
  }

  /// Two-step cryptographic login matching Phase 1 backend:
  /// 1. Request one-time challenge nonce (`POST /auth/challenge`)
  /// 2. Sign canonical payload with installation Ed25519 key & submit (`POST /auth/login`)
  Future<LoginResult> loginStudent({
    required String identifier,
    required String password,
  }) async {
    final trimmed = identifier.trim();
    final normalizedIdentifier =
        trimmed.contains('@') ? trimmed.toLowerCase() : _normalizePhone(trimmed);

    final challenge = await _api.post<({String challengeId, String nonce})>(
      '/auth/challenge',
      parser: (json) {
        final m = json as Map<String, dynamic>;
        return (
          challengeId: m['challengeId'] as String,
          nonce: m['nonce'] as String,
        );
      },
    );

    final signedDevice = await _deviceIdentity.buildSignedLoginContext(
      challengeId: challenge.challengeId,
      nonce: challenge.nonce,
      normalizedIdentifier: normalizedIdentifier,
    );

    final result = await _api.post<LoginResult>(
      '/auth/login',
      data: {
        'identifier': normalizedIdentifier,
        'password': password,
        'deviceContext': signedDevice.toJson(),
      },
      parser: (json) {
        final m = json as Map<String, dynamic>;
        return LoginResult(
          accessToken: m['accessToken'] as String,
          refreshToken: m['refreshToken'] as String,
          user: StudentUserModel.fromJson(m['user'] as Map<String, dynamic>),
          deviceBinding: m['deviceBinding'] is Map<String, dynamic>
              ? DeviceBindingSummary.fromJson(m['deviceBinding'] as Map<String, dynamic>)
              : null,
        );
      },
    );

    await _secureStorage.saveTokens(
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    );
    return result;
  }

  Future<StudentUserModel> fetchMe() async {
    return _api.get<StudentUserModel>(
      '/auth/me',
      parser: (json) => StudentUserModel.fromJson(json as Map<String, dynamic>),
    );
  }

  Future<void> logout() async {
    try {
      await _api.post<bool>('/auth/logout', parser: (_) => true);
    } catch (_) {
      // Clear local credentials even if network fails
    } finally {
      await _secureStorage.clearTokens();
    }
  }

  Future<void> requestPasswordReset(String identifier) async {
    await _api.post<bool>(
      '/auth/password-reset/request',
      data: {'identifier': identifier.trim()},
      parser: (_) => true,
    );
  }

  Future<void> confirmPasswordReset({
    required String token,
    required String newPassword,
  }) async {
    await _api.post<bool>(
      '/auth/password-reset/confirm',
      data: {'token': token.trim(), 'newPassword': newPassword},
      parser: (_) => true,
    );
  }

  Future<bool> hasStoredTokens() async {
    final access = await _secureStorage.readAccessToken();
    final refresh = await _secureStorage.readRefreshToken();
    return (access != null && access.isNotEmpty) || (refresh != null && refresh.isNotEmpty);
  }

  static String _normalizePhone(String raw) {
    final cleaned = raw.trim().replaceAll(RegExp(r'[\s\-()]'), '');
    if (cleaned.startsWith('00')) {
      return '+${cleaned.substring(2)}';
    }
    return cleaned;
  }
}

final authRepositoryProvider = Provider<AuthRepository>(
  (ref) => AuthRepository(
    apiClient: ref.watch(apiClientProvider),
    secureStorage: ref.watch(secureStorageProvider),
    deviceIdentity: ref.watch(deviceIdentityServiceProvider),
  ),
);
