# Phase 3 Architecture & Build Guide — Flutter Student Mobile App (`apps/mobile`)

- **Framework:** Flutter + Dart (Material 3, Arabic default RTL + English support)
- **State Management:** Riverpod (`flutter_riverpod`)
- **Navigation:** GoRouter with reactive auth, account-status, and device-security guards
- **Networking:** Dio + single-flight refresh token rotation + automatic `X-App-Instance-Id` injection
- **Security Storage:** `flutter_secure_storage` (Android EncryptedSharedPreferences / iOS Keychain) + Ed25519 SPKI PEM installation keypair matching Phase 1 `verifyAsymmetricSignature`
- **DRM Status:** Phase 3 deliberately contains **zero unprotected video playback**; `ProtectedVideoEntryScreen` and `OfflineDownloadsScreen` establish the strict entry points ready for Phase 4 native VdoCipher Widevine/FairPlay integration.

---

## 1. Feature-First Architecture (`apps/mobile/lib/`)

| Layer / Feature | Location | Responsibility |
|---|---|---|
| Core Networking | `lib/core/networking/` | `ApiClient` (Dio, Bearer JWT, `x-app-instance-id`, single-flight refresh rotation), `ApiException` (bilingual error codes) |
| Device Identity | `lib/core/security/` | `DeviceIdentityService` (Ed25519 keypair + SPKI PEM + challenge signing) + `MethodChannelDeviceBridge` (`com.coursatak.app/device_identity`) |
| Secure & Local Storage | `lib/core/storage/` | `SecureStorageService` (tokens, device keys), `LocalPrefsService` (onboarding, theme, locale) |
| Theme & Localization | `lib/core/theme/`, `lib/core/localization/` | Material 3 Light/Dark Arabic RTL themes + `AppStrings` |
| Auth & Security Flows | `lib/features/{splash,onboarding,authentication,registration,approval_status,security_status}/` | Registration (`PENDING`), cryptographic login, password reset, pending approval, blocked device/account screens |
| Learning & Discovery | `lib/features/{home,subjects,instructors,catalog,courses,lessons,pdf_reader,video_player,offline_downloads,profile,notifications,settings}/` | Multi-subject catalog, enrollment status gating, lesson navigation, short-lived signed PDF materials, profile, notifications, settings |
| Native Android & iOS Bridges | `android/.../MainActivity.kt`, `ios/Runner/AppDelegate.swift` | Device metadata, Play Integrity / App Attest hooks, Phase 4 `FLAG_SECURE` & `UIScreen.isCaptured` channels |

---

## 2. Running Analyzer, Tests & Builds

### Inside Docker (Zero Local Flutter Install Needed)
```bash
# Install packages, run static analyzer, and execute all unit + widget tests
docker run --rm -v "${PWD}/apps/mobile:/app" -w /app ghcr.io/cirruslabs/flutter:stable \
  sh -c "flutter pub get && flutter analyze && flutter test"
```

### Android Build (Local Flutter SDK >= 3.47 / verified on Flutter 3.50.3)
```bash
cd apps/mobile
flutter pub get

# Debug build against local Docker API (Android Emulator loopback 10.0.2.2)
flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1 \
  --dart-define=DEV_ATTESTATION_TOKEN=mock_strong_play_integrity

# Release APK / App Bundle (production API URL, never pass DEV_ATTESTATION_TOKEN)
flutter build appbundle --release --dart-define=API_BASE_URL=https://api.yourdomain.com/api/v1
```

### iOS Build (macOS + Xcode 16+)
```bash
cd apps/mobile
flutter pub get
cd ios && pod install && cd ..

# Simulator debug run
flutter run --dart-define=API_BASE_URL=http://localhost:3000/api/v1 \
  --dart-define=DEV_ATTESTATION_TOKEN=mock_strong_play_integrity

# Release IPA
flutter build ipa --release --dart-define=API_BASE_URL=https://api.yourdomain.com/api/v1
```
