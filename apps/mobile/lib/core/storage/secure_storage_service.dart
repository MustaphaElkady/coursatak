import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Abstraction over hardware-backed Keystore/Keychain storage for tokens, device keys,
/// and offline DRM entitlement metadata (never persisted in plaintext SharedPreferences).
abstract class SecureKeyValueStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

class FlutterSecureStorageAdapter implements SecureKeyValueStore {
  FlutterSecureStorageAdapter({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(encryptedSharedPreferences: true),
              iOptions: IOSOptions(
                accessibility: KeychainAccessibility.first_unlock_this_device,
              ),
            );

  final FlutterSecureStorage _storage;

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) => _storage.write(key: key, value: value);

  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

class SecureStorageService {
  SecureStorageService(this._store);

  final SecureKeyValueStore _store;

  static const _kAccessToken = 'coursatak_access_token';
  static const _kRefreshToken = 'coursatak_refresh_token';
  static const _kAppInstanceId = 'coursatak_app_instance_id';
  static const _kDevicePrivateSeed = 'coursatak_ed25519_seed_b64';
  static const _kDevicePublicPem = 'coursatak_ed25519_pub_pem';
  static const _kOfflineEntitlements = 'coursatak_offline_entitlements_v1';

  Future<String?> readAccessToken() => _store.read(_kAccessToken);
  Future<String?> readRefreshToken() => _store.read(_kRefreshToken);

  Future<void> saveTokens({
    required String accessToken,
    required String refreshToken,
  }) async {
    await _store.write(_kAccessToken, accessToken);
    await _store.write(_kRefreshToken, refreshToken);
  }

  Future<void> clearTokens() async {
    await _store.delete(_kAccessToken);
    await _store.delete(_kRefreshToken);
  }

  Future<String?> readAppInstanceId() => _store.read(_kAppInstanceId);
  Future<void> saveAppInstanceId(String id) => _store.write(_kAppInstanceId, id);

  Future<String?> readDevicePrivateSeed() => _store.read(_kDevicePrivateSeed);
  Future<void> saveDevicePrivateSeed(String b64) => _store.write(_kDevicePrivateSeed, b64);

  Future<String?> readDevicePublicPem() => _store.read(_kDevicePublicPem);
  Future<void> saveDevicePublicPem(String pem) => _store.write(_kDevicePublicPem, pem);

  Future<String?> readOfflineEntitlementsJson() => _store.read(_kOfflineEntitlements);
  Future<void> saveOfflineEntitlementsJson(String jsonStr) =>
      _store.write(_kOfflineEntitlements, jsonStr);
  Future<void> clearOfflineEntitlements() => _store.delete(_kOfflineEntitlements);
}
