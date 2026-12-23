import 'package:material_ui/material_ui.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Non-sensitive local preferences (onboarding completion, theme mode, locale).
class LocalPrefsService {
  LocalPrefsService(this._prefs);

  final SharedPreferences _prefs;

  static const _kOnboardingSeen = 'coursatak_onboarding_seen';
  static const _kThemeMode = 'coursatak_theme_mode';
  static const _kLocaleCode = 'coursatak_locale_code';

  bool get hasSeenOnboarding => _prefs.getBool(_kOnboardingSeen) ?? false;

  Future<void> markOnboardingSeen() async {
    await _prefs.setBool(_kOnboardingSeen, true);
  }

  ThemeMode get themeMode {
    switch (_prefs.getString(_kThemeMode)) {
      case 'dark':
        return ThemeMode.dark;
      case 'light':
        return ThemeMode.light;
      default:
        return ThemeMode.system;
    }
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    final val = switch (mode) {
      ThemeMode.dark => 'dark',
      ThemeMode.light => 'light',
      ThemeMode.system => 'system',
    };
    await _prefs.setString(_kThemeMode, val);
  }

  String get localeCode => _prefs.getString(_kLocaleCode) ?? 'ar';

  Future<void> setLocaleCode(String code) async {
    await _prefs.setString(_kLocaleCode, code);
  }
}
