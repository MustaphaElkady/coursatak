import 'dart:async';

import 'package:cupertino_ui/cupertino_ui.dart' show GlobalCupertinoLocalizations;
import 'package:flutter_localizations/flutter_localizations.dart' show GlobalWidgetsLocalizations;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';

import 'package:coursatak_mobile/core/config/app_config.dart';
import 'package:coursatak_mobile/core/networking/api_client.dart';
import 'package:coursatak_mobile/core/security/device_identity_service.dart';
import 'package:coursatak_mobile/core/security/screen_security_service.dart';
import 'package:coursatak_mobile/core/storage/secure_storage_service.dart';
import 'package:coursatak_mobile/features/offline_downloads/data/drm_download_bridge.dart';
import 'package:coursatak_mobile/features/offline_downloads/presentation/offline_download_controller.dart';
import 'package:coursatak_mobile/features/video_player/data/protected_video_repository.dart';
import 'package:coursatak_mobile/features/video_player/presentation/dynamic_watermark_overlay.dart';
import 'package:coursatak_mobile/features/video_player/presentation/protected_video_player_screen.dart';
import 'package:coursatak_mobile/shared/models/drm_models.dart';
import 'package:coursatak_mobile/shared/services/core_providers.dart';

import '../core/device_identity_and_api_test.dart';

class FakeScreenSecurityBridge implements ScreenSecurityBridge {
  final StreamController<ScreenSecurityEvent> _controller =
      StreamController<ScreenSecurityEvent>.broadcast(sync: true);

  bool protectionEnabled = false;
  bool captured = false;

  void emitEvent(ScreenSecurityEvent event) {
    if (event.type == ScreenSecurityEventType.captureStateChanged) {
      captured = event.isCaptured;
    }
    _controller.add(event);
  }

  @override
  Future<void> setProtectionEnabled(bool enabled) async {
    protectionEnabled = enabled;
  }

  @override
  Future<bool> isScreenCaptured() async => captured;

  @override
  Future<DeviceIntegritySignals> inspectIntegritySignals() async =>
      const DeviceIntegritySignals();

  @override
  Stream<ScreenSecurityEvent> get events => _controller.stream;

  void dispose() => unawaited(_controller.close());
}

class FakeDrmDownloadBridge implements DrmDownloadBridge {
  final StreamController<DrmDownloadEvent> _controller =
      StreamController<DrmDownloadEvent>.broadcast();
  final List<String> enqueuedMediaIds = [];
  final List<String> removedMediaIds = [];
  final Set<String> expiredMediaIds = {};

  void emit(DrmDownloadEvent event) => _controller.add(event);

  @override
  Stream<DrmDownloadEvent> get events => _controller.stream;

  @override
  Future<void> enqueueDownload({
    required String otp,
    required String playbackInfo,
    required String mediaId,
  }) async {
    enqueuedMediaIds.add(mediaId);
  }

  @override
  Future<void> removeDownload(String mediaId) async {
    removedMediaIds.add(mediaId);
  }

  @override
  Future<void> stopDownload(String mediaId) async {}

  @override
  Future<void> resumeDownload(String mediaId) async {}

  @override
  Future<bool> isMediaExpired(String mediaId) async => expiredMediaIds.contains(mediaId);

  @override
  void dispose() => unawaited(_controller.close());
}

class FakeProtectedVideoRepository extends ProtectedVideoRepository {
  FakeProtectedVideoRepository(super.api);

  OnlinePlaybackAuthModel? onlineAuth;
  OfflineLicenseAuthModel? offlineAuth;
  HeartbeatResult heartbeatResult = const HeartbeatResult(status: 'CONTINUE');
  List<OfflineSyncItemResult> syncResults = const [];

  final List<String> watermarkEventTypes = [];
  final List<String> confirmedLicenseIds = [];
  final List<String> endedSessionIds = [];

  @override
  Future<OnlinePlaybackAuthModel> authorizeOnlinePlayback(String lessonId) async =>
      onlineAuth ??
      OnlinePlaybackAuthModel(
        sessionId: 'ses-online-1',
        lessonId: lessonId,
        mediaId: 'vdo_media_chem_1',
        provider: 'VDOCIPHER',
        otp: 'otp-online-xyz',
        playbackInfo: 'playback-info-xyz',
        expiresAt: DateTime.now().add(const Duration(minutes: 15)),
        watermark: _sampleWatermark(),
      );

  @override
  Future<HeartbeatResult> heartbeatSession(String sessionId) async => heartbeatResult;

  @override
  Future<void> endSession(String sessionId) async {
    endedSessionIds.add(sessionId);
  }

  @override
  Future<void> recordWatermarkEvent({
    required String sessionId,
    required String eventType,
    Map<String, dynamic> metadata = const {},
  }) async {
    watermarkEventTypes.add(eventType);
  }

  @override
  Future<OfflineLicenseAuthModel> requestOfflineLicense(String lessonId) async =>
      offlineAuth ??
      OfflineLicenseAuthModel(
        licenseId: 'lic-offline-1',
        downloadRecordId: 'dl-1',
        lessonId: lessonId,
        mediaId: 'vdo_media_chem_1',
        status: 'ISSUED',
        provider: 'VDOCIPHER',
        otp: 'otp-offline-xyz',
        playbackInfo: 'playback-info-off',
        expiresAt: DateTime.now().add(const Duration(days: 7)),
        watermark: _sampleWatermark(sessionTag: 'OFF-11223344'),
      );

  @override
  Future<void> confirmOfflineDownload({required String licenseId, int? fileSizeBytes}) async {
    confirmedLicenseIds.add(licenseId);
  }

  @override
  Future<List<OfflineSyncItemResult>> syncOfflineLicenses(List<String> licenseIds) async =>
      syncResults;
}

SignedWatermarkModel _sampleWatermark({
  String sessionTag = 'SES-87654321',
  DateTime? expiresAt,
}) =>
    SignedWatermarkModel(
      displayName: 'أحمد الكيميائي',
      maskedPhone: '+20 10X XXX 5678',
      studentCode: 'STU-000123',
      sessionTag: sessionTag,
      issuedAt: DateTime.now().subtract(const Duration(minutes: 1)),
      expiresAt: expiresAt ?? DateTime.now().add(const Duration(days: 7)),
      signature: 'valid-hmac-signature',
    );

void main() {
  group('DynamicWatermarkOverlay', () {
    testWidgets('renders student metadata and repositions dynamically on timer tick',
        (tester) async {
      await tester.pumpWidget(
        MaterialApp(
          home: Scaffold(
            body: SizedBox(
              width: 400,
              height: 240,
              child: Stack(
                children: [
                  DynamicWatermarkOverlay(
                    watermark: _sampleWatermark(),
                    moveInterval: const Duration(milliseconds: 200),
                    randomSeed: 42,
                  ),
                ],
              ),
            ),
          ),
        ),
      );

      expect(find.textContaining('أحمد الكيميائي'), findsOneWidget);
      expect(find.textContaining('STU-000123'), findsOneWidget);
      expect(find.textContaining('+20 10X XXX 5678'), findsOneWidget);
      expect(find.textContaining('SES-87654321'), findsOneWidget);

      final alignBefore = tester.widget<AnimatedAlign>(find.byType(AnimatedAlign)).alignment;
      await tester.pump(const Duration(milliseconds: 250));
      final alignAfter = tester.widget<AnimatedAlign>(find.byType(AnimatedAlign)).alignment;

      expect(alignAfter, isNot(equals(alignBefore)));
    });
  });

  group('ProtectedVideoPlayerScreen (Online DRM, Capture Blackout & Heartbeat Revocation)', () {
    testWidgets(
      'enables FLAG_SECURE, shows moving watermark, obscures video on capture detection, and logs telemetry',
      (tester) async {
        final store = InMemorySecureStore();
        final secureStorage = SecureStorageService(store);
        const cfg = AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null);
        final deviceIdentity = DeviceIdentityService(
          secureStorage: secureStorage,
          nativeBridge: FakeNativeBridge(),
          config: cfg,
        );
        final api = ApiClient(
          config: cfg,
          secureStorage: secureStorage,
          deviceIdentity: deviceIdentity,
        );
        final fakeRepo = FakeProtectedVideoRepository(api);
        final fakeSecurity = FakeScreenSecurityBridge();
        final fakeDownloadBridge = FakeDrmDownloadBridge();

        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              secureKeyValueStoreProvider.overrideWithValue(store),
              nativeDeviceBridgeProvider.overrideWithValue(FakeNativeBridge()),
              screenSecurityBridgeProvider.overrideWithValue(fakeSecurity),
              drmDownloadBridgeProvider.overrideWithValue(fakeDownloadBridge),
              protectedVideoRepositoryProvider.overrideWithValue(fakeRepo),
              playbackHeartbeatIntervalProvider.overrideWithValue(const Duration(hours: 1)),
              protectedPlayerSurfaceBuilderProvider.overrideWithValue(
                (context, config, onControllerCreated, onError) => Container(
                  key: const Key('fake_vdo_player_surface'),
                  color: Colors.blueGrey,
                  child: Center(child: Text('VDO:${config.mediaId}')),
                ),
              ),
            ],
            child: const MaterialApp(
              locale: Locale('ar'),
              supportedLocales: [Locale('ar'), Locale('en')],
              localizationsDelegates: [
                GlobalMaterialLocalizations.delegate,
                GlobalWidgetsLocalizations.delegate,
                GlobalCupertinoLocalizations.delegate,
              ],
              home: ProtectedVideoPlayerScreen(lessonId: 'les-chem-1'),
            ),
          ),
        );

        await tester.pump();
        await tester.pump(const Duration(milliseconds: 50));

        // 1. Native capture protection enabled & DRM surface + moving watermark visible
        expect(fakeSecurity.protectionEnabled, isTrue);
        expect(find.byKey(const Key('fake_vdo_player_surface')), findsOneWidget);
        expect(find.byKey(const Key('dynamic_watermark_badge')), findsOneWidget);
        expect(fakeRepo.watermarkEventTypes, contains('RENDERED'));

        // 2. Simulate iOS/Android screen recording activation -> instant blackout curtain
        fakeSecurity.emitEvent(
          const ScreenSecurityEvent(
            type: ScreenSecurityEventType.captureStateChanged,
            isCaptured: true,
          ),
        );
        await tester.pump();

        expect(find.byKey(const Key('security_blackout_curtain')), findsOneWidget);
        expect(find.byKey(const Key('fake_vdo_player_surface')), findsNothing);
        expect(fakeRepo.watermarkEventTypes, contains('CAPTURE_DETECTED'));

        // 3. Stop screen capture -> video & watermark resume
        fakeSecurity.emitEvent(
          const ScreenSecurityEvent(
            type: ScreenSecurityEventType.captureStateChanged,
            isCaptured: false,
          ),
        );
        await tester.pump();

        expect(find.byKey(const Key('security_blackout_curtain')), findsNothing);
        expect(find.byKey(const Key('fake_vdo_player_surface')), findsOneWidget);

        // 4. Dispose screen -> native protection disabled & session ended cleanly
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pump();
        expect(fakeSecurity.protectionEnabled, isFalse);
        expect(fakeRepo.endedSessionIds, contains('ses-online-1'));

        fakeSecurity.dispose();
        fakeDownloadBridge.dispose();
      },
    );

    testWidgets('immediately terminates playback when server heartbeat returns TERMINATE',
        (tester) async {
      final store = InMemorySecureStore();
      final secureStorage = SecureStorageService(store);
      const cfg = AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null);
      final deviceIdentity = DeviceIdentityService(
        secureStorage: secureStorage,
        nativeBridge: FakeNativeBridge(),
        config: cfg,
      );
      final api = ApiClient(
        config: cfg,
        secureStorage: secureStorage,
        deviceIdentity: deviceIdentity,
      );
      final fakeRepo = FakeProtectedVideoRepository(api)
        ..heartbeatResult = const HeartbeatResult(
          status: 'TERMINATE',
          reason: 'ENROLLMENT_REVOKED',
        );
      final fakeSecurity = FakeScreenSecurityBridge();
      final fakeDownloadBridge = FakeDrmDownloadBridge();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            secureKeyValueStoreProvider.overrideWithValue(store),
            nativeDeviceBridgeProvider.overrideWithValue(FakeNativeBridge()),
            screenSecurityBridgeProvider.overrideWithValue(fakeSecurity),
            drmDownloadBridgeProvider.overrideWithValue(fakeDownloadBridge),
            protectedVideoRepositoryProvider.overrideWithValue(fakeRepo),
            playbackHeartbeatIntervalProvider.overrideWithValue(const Duration(milliseconds: 120)),
            protectedPlayerSurfaceBuilderProvider.overrideWithValue(
              (context, config, onControllerCreated, onError) =>
                  const SizedBox(key: Key('fake_vdo_player_surface')),
            ),
          ],
          child: const MaterialApp(
            locale: Locale('ar'),
            supportedLocales: [Locale('ar'), Locale('en')],
            localizationsDelegates: [
              GlobalMaterialLocalizations.delegate,
              GlobalWidgetsLocalizations.delegate,
              GlobalCupertinoLocalizations.delegate,
            ],
            home: ProtectedVideoPlayerScreen(lessonId: 'les-chem-1'),
          ),
        ),
      );

      await tester.pump();
      await tester.pump(const Duration(milliseconds: 50));
      expect(find.byKey(const Key('fake_vdo_player_surface')), findsOneWidget);

      // Advance past heartbeat tick -> player surface removed and Arabic termination message shown
      await tester.pump(const Duration(milliseconds: 160));
      await tester.pump();

      expect(find.byKey(const Key('fake_vdo_player_surface')), findsNothing);
      expect(find.text('تم إيقاف جلسة المشاهدة فوراً'), findsOneWidget);
      expect(find.text('ENROLLMENT_REVOKED'), findsOneWidget);

      await tester.pumpWidget(const SizedBox.shrink());
      fakeSecurity.dispose();
      fakeDownloadBridge.dispose();
    });
  });

  group('OfflineDownloadController (Encrypted Download, Offline Verification & Reconnect Purge)', () {
    test('enqueues VdoCipher download, confirms completion, enforces offline gates, and purges on revoke',
        () async {
      final store = InMemorySecureStore();
      final secureStorage = SecureStorageService(store);
      const cfg = AppConfig(apiBaseUrl: 'http://localhost:3000/api/v1', devAttestationToken: null);
      final deviceIdentity = DeviceIdentityService(
        secureStorage: secureStorage,
        nativeBridge: FakeNativeBridge(),
        config: cfg,
      );
      final api = ApiClient(
        config: cfg,
        secureStorage: secureStorage,
        deviceIdentity: deviceIdentity,
      );
      final fakeRepo = FakeProtectedVideoRepository(api);
      final fakeBridge = FakeDrmDownloadBridge();

      final controller = OfflineDownloadController(
        repository: fakeRepo,
        secureStorage: secureStorage,
        deviceIdentity: deviceIdentity,
        downloadBridge: fakeBridge,
      );
      await controller.loadLocalEntitlements();

      // 1. Start encrypted download -> enqueues in VdoCipher bridge and persists in secure storage
      await controller.startDownload(
        lessonId: 'les-1',
        lessonTitleAr: 'المحاضرة الأولى: الألكانات',
        courseId: 'course-1',
        studentId: 'stu-1',
      );
      expect(fakeBridge.enqueuedMediaIds, equals(['vdo_media_chem_1']));

      // Before completion, offline playback is rejected
      final preCheck = await controller.verifyOfflinePlaybackEligibility(
        lessonId: 'les-1',
        currentStudentId: 'stu-1',
      );
      expect(preCheck.allowed, isFalse);

      // 2. Native SDK finishes encrypted download -> confirms with backend and unlocks offline playback
      fakeBridge.emit(
        const DrmDownloadEvent(
          mediaId: 'vdo_media_chem_1',
          kind: DrmDownloadEventKind.completed,
          percent: 100,
        ),
      );
      await Future<void>.delayed(const Duration(milliseconds: 20));
      expect(fakeRepo.confirmedLicenseIds, contains('lic-offline-1'));

      final eligible = await controller.verifyOfflinePlaybackEligibility(
        lessonId: 'les-1',
        currentStudentId: 'stu-1',
      );
      expect(eligible.allowed, isTrue);
      expect(eligible.record?.watermark.studentCode, equals('STU-000123'));

      // 3. Different student account is strictly denied access to the local offline entitlement
      final wrongStudent = await controller.verifyOfflinePlaybackEligibility(
        lessonId: 'les-1',
        currentStudentId: 'stu-other',
      );
      expect(wrongStudent.allowed, isFalse);

      // 4. Native Android Widevine expiration blocks offline playback locally
      fakeBridge.expiredMediaIds.add('vdo_media_chem_1');
      final expiredCheck = await controller.verifyOfflinePlaybackEligibility(
        lessonId: 'les-1',
        currentStudentId: 'stu-1',
      );
      expect(expiredCheck.allowed, isFalse);
      expect(expiredCheck.reasonAr, contains('انتهت صلاحية الترخيص'));
      fakeBridge.expiredMediaIds.remove('vdo_media_chem_1');

      // 5. Reconnect sync receives server revocation -> purges local DRM media & secure entitlement
      fakeRepo.syncResults = [
        OfflineSyncItemResult(
          licenseId: 'lic-offline-1',
          lessonId: 'les-1',
          mediaId: 'vdo_media_chem_1',
          status: 'REVOKED',
          mustDeleteLocalMedia: true,
          expiresAt: DateTime.now(),
        ),
      ];
      final purged = await controller.syncOnReconnect(currentStudentId: 'stu-1');
      expect(purged, equals(1));
      expect(fakeBridge.removedMediaIds, contains('vdo_media_chem_1'));
      expect(controller.state.records, isEmpty);

      controller.dispose();
      fakeBridge.dispose();
    });
  });
}
