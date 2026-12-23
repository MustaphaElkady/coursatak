# Phase 4 Security Test Matrix, Device Compatibility & Offline Limitations

> **Scope:** Coursatak Protected Video Player (`apps/mobile`), Production VdoCipher DRM Adapter (`apps/api`), Encrypted Offline Downloads, Dynamic Moving Watermark, Android `FLAG_SECURE` + Play Integrity, and iOS Capture Detection + App Attest.

---

## 1. Honest Anti-Piracy & Offline Revocation Boundaries

Per the platform architecture principles, **we never promise impossible DRM or capture guarantees**:

| Threat / Capability | What Coursatak Enforces | Known Platform Limitations (Honest Disclosure) |
|---|---|---|
| **Raw File / URL Extraction** | Backend never issues raw MP4/HLS URLs; VdoCipher Widevine (Android) & FairPlay (iOS) encrypt media segments and bind playback to hardware/OS DRM keys. Permanent `VDOCIPHER_API_SECRET` lives strictly on the NestJS server. | Requires `DRM_PROVIDER=VDOCIPHER` in production (`PLACEHOLDER` is rejected in `NODE_ENV=production` by `env.schema.ts`). |
| **Android Screenshots & Screen Recording** | `WindowManager.LayoutParams.FLAG_SECURE` applied on `MainActivity` (`FlutterFragmentActivity`) throughout protected playback; `allowAdbDebugging: false` on VdoCipher player; Android 14+ `ScreenCaptureCallback` logs `CAPTURE_DETECTED`. | Android officially documents that `FLAG_SECURE` cannot stop an external physical camera filming the screen, nor certain privileged system/root capture surfaces. |
| **iOS Screen Recording & Screenshots** | `UIScreen.capturedDidChangeNotification` triggers BOTH a native black `UIView` privacy curtain (`AppDelegate.swift`) AND Flutter blackout + automatic pause + server `CAPTURE_DETECTED` telemetry; `willResignActiveNotification` hides lecture frames from App Switcher; `userDidTakeScreenshotNotification` logs `CAPTURE_DETECTED` and warns student. | iOS does not allow third-party apps to block the hardware screenshot button prior to capture (`userDidTakeScreenshotNotification` fires post-capture). FairPlay DRM itself blanks hardware-protected video layers on certified iOS displays during screen recording/AirPlay. |
| **Dynamic Moving Watermark (Online & Offline)** | **Dual-layer defense:** (1) VdoCipher server-side `rtext` moving annotation in OTP generation, AND (2) Flutter `DynamicWatermarkOverlay` using server-signed `SignedWatermarkPayload` stored in `flutter_secure_storage` (Keystore/Keychain). Displays student display name, partially masked phone, `STU-*` student code, and session/license tag with randomized movement every 5s. | Visible in both online and offline modes with zero network polling. Can deter and trace external camera filming back to the exact student account and playback session. |
| **Instant Offline Revocation** | Revoking enrollment or banning a student immediately blocks: (1) new online playback authorization, (2) active online sessions within ≤30 seconds via `/video/sessions/:id/heartbeat`, (3) new offline downloads & renewals, and (4) purges downloaded media locally via `/offline-licenses/sync` as soon as the app reconnects. | **An air-gapped (completely offline) phone cannot receive an instant server push revocation** while disconnected. Mitigation: keep `defaultOfflineLicenseDays` as short as practical (default **7 days**, configurable per course/platform) and cap expiry at `enrollment.expiresAt`. |

---

## 2. Automated Verification Coverage (CI-Verified)

| Layer | Suite | Verified Scenarios |
|---|---|---|
| **Backend Unit** | [vdocipher-drm.adapter.spec.ts](file:///d:/projects/coursatak/apps/api/src/integrations/drm-provider/vdocipher-drm.adapter.spec.ts) | S3 multipart upload credentials (`PUT /videos`), online OTP + moving `rtext` watermark annotation, persistent offline OTP (`licenseRules` JSON string), remote status mapping, honest `{ revokedRemotely: false }`, upstream 503 -> `DRM_PROVIDER_UNAVAILABLE` with zero secret leak, `env.schema.ts` rejecting `DRM_PROVIDER=VDOCIPHER` without secret. |
| **Backend Live E2E** | [security-and-entitlements.e2e-spec.ts](file:///d:/projects/coursatak/apps/api/test/security-and-entitlements.e2e-spec.ts) | Three-gate playback authorization, blocking video while security alert is open, immediate heartbeat `TERMINATE` upon enrollment revocation, offline license issuance & reconnect revocation sync (`REVOCATION_PENDING -> REVOKED`), audit trail preservation. |
| **Mobile Unit & Widget** | [drm_player_and_offline_test.dart](file:///d:/projects/coursatak/apps/mobile/test/features/drm_player_and_offline_test.dart) | Dynamic watermark rendering & randomized movement on timer tick; `FLAG_SECURE` activation/deactivation; real-time screen capture blackout curtain & `CAPTURE_DETECTED` telemetry; online heartbeat `TERMINATE` unmounting player; VdoCipher offline enqueue/completion/confirm, cross-student isolation, Widevine expiration block, and reconnect revocation purge. |

---

## 3. Mandatory Physical-Device VdoCipher POC Test Matrix (Pre-Production Sign-Off)

Before signing an annual VdoCipher plan or releasing to Google Play / App Store, execute all **8 mandatory real-device checks** on at least one physical **Android (API 29–35, Widevine L1/L3)** and one physical **iPhone/iPad (iOS 16–18, FairPlay)**:

| # | Test Case | Expected Result | Pass Criteria |
|---|---|---|---|
| **1** | **Encrypted Offline Download (Android)** | Student taps "تحميل للمشاهدة أوفلاين" -> `VdoDownloadManager` downloads encrypted Widevine media into private app storage. | Media plays in Airplane Mode; inspecting `/Android/data/com.coursatak.app/` yields no playable `.mp4`. |
| **2** | **Encrypted Offline Download (iOS)** | Student downloads lecture on physical iPhone/iPad -> FairPlay persistent `.movpkg` asset stored in sandbox. | Media plays in Airplane Mode; Files app / iTunes sharing exposes zero unencrypted video. |
| **3** | **Offline Playback Without Internet** | Enable Airplane Mode, force-close & relaunch app, open Downloads -> Play Offline. | Local `OfflineEntitlementRecord` validates `(studentId, appInstanceId, expiresAt)` and plays with moving watermark and zero network errors. |
| **4** | **License Expiration & Reconnect Revocation** | (a) Set test course `offlineLicenseDaysOverride = 1` (or short rental test) and allow expiry; (b) Revoke enrollment in Admin Dashboard while phone is offline, then reconnect. | (a) Expired media refuses playback locally until online renewal; (b) On reconnect, `syncOnReconnect` calls `VdoDownloadManager.remove(mediaId)` and deletes local entitlement. |
| **5** | **Student-Specific Moving Watermark (Online & Offline)** | Watch lecture online and in Airplane Mode across portrait & landscape fullscreen. | Both VdoCipher `rtext` and Flutter `DynamicWatermarkOverlay` show display name, masked phone, `STU-*` ID, and session tag, moving every 5s without blocking controls. |
| **6** | **Screenshot & Screen Recording Protection** | Attempt system screenshot, built-in screen recorder, and AirPlay/HDMI mirroring on Android & iOS. | Android blocks capture (black frame via `FLAG_SECURE` + API 34 callback); iOS shows instant black security curtain + pauses video + logs `CAPTURE_DETECTED` in `watermark_events` & `audit_logs`. |
| **7** | **App Reinstall & Device Reset** | Uninstall & reinstall app on same phone -> login. | New Ed25519 keypair + `appInstanceId` triggers `PROBABLE_REINSTALL` security alert; old offline licenses are unplayable; Admin `Approve & Reset Device` binds new installation cleanly. |
| **8** | **SDK & OS Version Compatibility** | Build release AAB (`flutter build appbundle --release`) and IPA (`flutter build ipa --release`) with `vdocipher_flutter ^2.9.0`, `compileSdk 35`, `minSdk 24`, iOS 14+, `FlutterFragmentActivity`, `Theme.AppCompat`, and `FOREGROUND_SERVICE_DATA_SYNC`. | Zero ProGuard/R8 crashes, zero FairPlay certificate errors, Play Integrity & App Attest tokens verified in `ATTESTATION_MODE=STRICT`. |

---

## 4. Production Deployment Checklist

1. Configure server-only `.env` values on backend:
   - `DRM_PROVIDER=VDOCIPHER`
   - `ALLOW_PLACEHOLDER_DRM=false`
   - `VDOCIPHER_API_SECRET=<your-server-only-vdocipher-secret>`
   - `ATTESTATION_MODE=STRICT` + `GOOGLE_PLAY_INTEGRITY_PACKAGE_NAME` + `APPLE_APP_ATTEST_TEAM_ID` / `APPLE_APP_ATTEST_BUNDLE_ID`
2. Set `com.coursatak.PLAY_INTEGRITY_CLOUD_PROJECT_NUMBER` in Android release build manifest/placeholders.
3. Verify `VDOCIPHER_API_SECRET` does **not** appear anywhere in `apps/mobile/` or `apps/web/` build bundles.
