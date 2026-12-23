import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../core/config/app_config.dart';
import '../../core/networking/api_client.dart';
import '../../core/security/device_identity_service.dart';
import '../../core/security/screen_security_service.dart';
import '../../core/storage/local_prefs_service.dart';
import '../../core/storage/secure_storage_service.dart';

final appConfigProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment());

final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError('sharedPreferencesProvider must be overridden in main()'),
);

final localPrefsProvider = Provider<LocalPrefsService>(
  (ref) => LocalPrefsService(ref.watch(sharedPreferencesProvider)),
);

final secureKeyValueStoreProvider = Provider<SecureKeyValueStore>(
  (ref) => FlutterSecureStorageAdapter(),
);

final secureStorageProvider = Provider<SecureStorageService>(
  (ref) => SecureStorageService(ref.watch(secureKeyValueStoreProvider)),
);

final nativeDeviceBridgeProvider = Provider<NativeDeviceBridge>(
  (ref) => MethodChannelDeviceBridge(),
);

final screenSecurityBridgeProvider = Provider<ScreenSecurityBridge>(
  (ref) => MethodChannelScreenSecurityBridge(),
);

final screenSecurityServiceProvider = Provider<ScreenSecurityService>(
  (ref) => ScreenSecurityService(ref.watch(screenSecurityBridgeProvider)),
);

final deviceIdentityServiceProvider = Provider<DeviceIdentityService>(
  (ref) => DeviceIdentityService(
    secureStorage: ref.watch(secureStorageProvider),
    nativeBridge: ref.watch(nativeDeviceBridgeProvider),
    config: ref.watch(appConfigProvider),
  ),
);

final apiClientProvider = Provider<ApiClient>(
  (ref) => ApiClient(
    config: ref.watch(appConfigProvider),
    secureStorage: ref.watch(secureStorageProvider),
    deviceIdentity: ref.watch(deviceIdentityServiceProvider),
  ),
);

class ThemeModeNotifier extends StateNotifier<ThemeMode> {
  ThemeModeNotifier(this._prefs) : super(_prefs.themeMode);
  final LocalPrefsService _prefs;

  Future<void> setThemeMode(ThemeMode mode) async {
    state = mode;
    await _prefs.setThemeMode(mode);
  }
}

final themeModeProvider = StateNotifierProvider<ThemeModeNotifier, ThemeMode>(
  (ref) => ThemeModeNotifier(ref.watch(localPrefsProvider)),
);

class LocaleNotifier extends StateNotifier<Locale> {
  LocaleNotifier(this._prefs) : super(Locale(_prefs.localeCode));
  final LocalPrefsService _prefs;

  Future<void> setLocale(String languageCode) async {
    state = Locale(languageCode);
    await _prefs.setLocaleCode(languageCode);
  }
}

final localeProvider = StateNotifierProvider<LocaleNotifier, Locale>(
  (ref) => LocaleNotifier(ref.watch(localPrefsProvider)),
);
