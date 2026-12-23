import 'dart:convert';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:coursatak_mobile/core/config/app_config.dart';
import 'package:coursatak_mobile/core/networking/api_client.dart';
import 'package:coursatak_mobile/core/networking/api_exception.dart';
import 'package:coursatak_mobile/core/security/device_identity_service.dart';
import 'package:coursatak_mobile/core/storage/secure_storage_service.dart';

class InMemorySecureStore implements SecureKeyValueStore {
  final Map<String, String> _data = {};

  @override
  Future<void> delete(String key) async => _data.remove(key);

  @override
  Future<String?> read(String key) async => _data[key];

  @override
  Future<void> write(String key, String value) async => _data[key] = value;
}

class FakeNativeBridge implements NativeDeviceBridge {
  @override
  Future<NativeDeviceMetadata> getDeviceMetadata() async => const NativeDeviceMetadata(
        platform: 'ANDROID',
        deviceManufacturer: 'Samsung',
        deviceModel: 'SM-S928B',
        osVersion: '14',
        vendorSignal: 'stable-android-vendor-id',
      );

  @override
  Future<String?> requestAttestationToken({required String challengeNonce}) async =>
      'mock_strong_play_integrity';

  @override
  Future<void> setScreenCaptureProtection(bool enabled) async {}
}

class MockDioAdapter implements HttpClientAdapter {
  MockDioAdapter(this.handler);

  final Future<ResponseBody> Function(RequestOptions options) handler;

  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) =>
      handler(options);
}

void main() {
  group('DeviceIdentityService (Ed25519 SPKI PEM & persistent installation identity)', () {
    test('persists installation UUID and Ed25519 keypair and produces verifiable signatures', () async {
      final store = InMemorySecureStore();
      final secureStorage = SecureStorageService(store);
      final service = DeviceIdentityService(
        secureStorage: secureStorage,
        nativeBridge: FakeNativeBridge(),
        config: const AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null),
      );

      final ctx1 = await service.buildSignedLoginContext(
        challengeId: 'ch-1',
        nonce: 'nonce-abc',
        normalizedIdentifier: '+201012345678',
      );
      final ctx2 = await service.buildSignedLoginContext(
        challengeId: 'ch-2',
        nonce: 'nonce-def',
        normalizedIdentifier: '+201012345678',
      );

      expect(ctx1.appInstanceId, equals(ctx2.appInstanceId));
      expect(ctx1.publicKeyPem, equals(ctx2.publicKeyPem));
      expect(ctx1.publicKeyPem, startsWith('-----BEGIN PUBLIC KEY-----'));
      expect(ctx1.publicKeyPem, endsWith('-----END PUBLIC KEY-----'));
      expect(ctx1.platform, equals('ANDROID'));
      expect(ctx1.deviceModel, equals('SM-S928B'));

      // Extract raw 32-byte Ed25519 public key after 12-byte SPKI header and verify signature
      final pemBody = ctx1.publicKeyPem
          .replaceAll('-----BEGIN PUBLIC KEY-----', '')
          .replaceAll('-----END PUBLIC KEY-----', '')
          .replaceAll('\n', '');
      final derBytes = base64Decode(pemBody);
      expect(derBytes.length, equals(44));
      final rawPubKey = SimplePublicKey(derBytes.sublist(12), type: KeyPairType.ed25519);

      final valid = await Ed25519().verify(
        utf8.encode('ch-1:nonce-abc:${ctx1.appInstanceId}:+201012345678'),
        signature: Signature(base64Decode(ctx1.signature), publicKey: rawPubKey),
      );
      expect(valid, isTrue);
    });
  });

  group('ApiClient headers, error parsing & security interception', () {
    test('attaches Bearer token & x-app-instance-id and maps Arabic error envelope', () async {
      final store = InMemorySecureStore();
      final secureStorage = SecureStorageService(store);
      await secureStorage.saveTokens(accessToken: 'jwt-123', refreshToken: 'ref-123');

      final deviceService = DeviceIdentityService(
        secureStorage: secureStorage,
        nativeBridge: FakeNativeBridge(),
        config: const AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null),
      );

      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api/v1'));
      String? seenAuth;
      String? seenInstanceId;
      dio.httpClientAdapter = MockDioAdapter((options) async {
        seenAuth = options.headers['Authorization'] as String?;
        seenInstanceId = options.headers['x-app-instance-id'] as String?;
        return ResponseBody.fromString(
          jsonEncode({
            'success': false,
            'error': {
              'code': ApiErrorCodes.deviceUnrecognizedHold,
              'message': 'Unrecognized device',
              'messageAr': 'تم إيقاف تسجيل الدخول لأن هذا الجهاز غير مرتبط بحسابك.',
            },
          }),
          403,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        );
      });

      ApiException? capturedSecurity;
      final client = ApiClient(
        config: const AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null),
        secureStorage: secureStorage,
        deviceIdentity: deviceService,
        dio: dio,
        onSecurityEvent: (e) => capturedSecurity = e,
      );

      await expectLater(
        () => client.get<Map<String, dynamic>>('/auth/me', parser: (j) => j as Map<String, dynamic>),
        throwsA(
          isA<ApiException>()
              .having((e) => e.code, 'code', ApiErrorCodes.deviceUnrecognizedHold)
              .having((e) => e.isDeviceSecurityBlock, 'isDeviceSecurityBlock', isTrue)
              .having((e) => e.localizedMessage(isArabic: true), 'ar', contains('غير مرتبط بحسابك')),
        ),
      );

      expect(seenAuth, equals('Bearer jwt-123'));
      expect(seenInstanceId, isNotNull);
      expect(seenInstanceId, isNotEmpty);
      expect(capturedSecurity?.code, equals(ApiErrorCodes.deviceUnrecognizedHold));
    });

    test('rotates tokens automatically on 401 and replays protected request with new Bearer token',
        () async {
      final store = InMemorySecureStore();
      final secureStorage = SecureStorageService(store);
      await secureStorage.saveTokens(accessToken: 'expired-jwt', refreshToken: 'refresh-1');

      final deviceService = DeviceIdentityService(
        secureStorage: secureStorage,
        nativeBridge: FakeNativeBridge(),
        config: const AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null),
      );

      var attempts = 0;
      final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api/v1'));
      dio.httpClientAdapter = MockDioAdapter((options) async {
        attempts += 1;
        if (options.headers['Authorization'] == 'Bearer expired-jwt') {
          return ResponseBody.fromString(
            jsonEncode({
              'success': false,
              'error': {
                'code': ApiErrorCodes.authTokenExpired,
                'message': 'Expired',
                'messageAr': 'منتهي',
              },
            }),
            401,
            headers: {
              Headers.contentTypeHeader: [Headers.jsonContentType],
            },
          );
        }
        return ResponseBody.fromString(
          jsonEncode({
            'success': true,
            'data': {'ok': true},
          }),
          200,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        );
      });

      final refreshDio = Dio(BaseOptions(baseUrl: 'http://localhost:3000/api/v1'));
      refreshDio.httpClientAdapter = MockDioAdapter((options) async {
        expect(options.path, equals('/auth/refresh'));
        return ResponseBody.fromString(
          jsonEncode({
            'success': true,
            'data': {
              'accessToken': 'fresh-jwt-2',
              'refreshToken': 'refresh-2',
            },
          }),
          200,
          headers: {
            Headers.contentTypeHeader: [Headers.jsonContentType],
          },
        );
      });

      final client = ApiClient(
        config: const AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null),
        secureStorage: secureStorage,
        deviceIdentity: deviceService,
        dio: dio,
        refreshDio: refreshDio,
      );

      final result = await client.get<Map<String, dynamic>>(
        '/courses',
        parser: (j) => j as Map<String, dynamic>,
      );

      expect(result['ok'], isTrue);
      expect(attempts, equals(2));
      expect(await secureStorage.readAccessToken(), equals('fresh-jwt-2'));
      expect(await secureStorage.readRefreshToken(), equals('refresh-2'));
    });

    test('parses Dio network timeout errors into localized Arabic ApiException', () {
      final err = DioException(
        requestOptions: RequestOptions(path: '/courses'),
        type: DioExceptionType.connectionTimeout,
      );
      final parsed = ApiException.fromDioError(err);
      expect(parsed.code, equals(ApiErrorCodes.networkError));
      expect(parsed.localizedMessage(isArabic: true), contains('الاتصال بالخادم'));
      expect(parsed.localizedMessage(isArabic: false), contains('internet connection'));
    });
  });
}
