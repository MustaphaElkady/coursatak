import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vdocipher_flutter/vdocipher_flutter.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/security/screen_security_service.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/drm_models.dart';
import '../../../shared/services/core_providers.dart';
import '../../authentication/presentation/auth_controller.dart';
import '../../offline_downloads/presentation/offline_download_controller.dart';
import '../data/protected_video_repository.dart';
import 'dynamic_watermark_overlay.dart';

class ProtectedPlayerConfig {
  const ProtectedPlayerConfig({
    required this.isOffline,
    required this.provider,
    required this.mediaId,
    required this.watermark,
    this.otp,
    this.playbackInfo,
    this.sessionId,
    this.expiresAt,
  });

  final bool isOffline;
  final String provider;
  final String mediaId;
  final String? otp;
  final String? playbackInfo;
  final String? sessionId;
  final DateTime? expiresAt;
  final SignedWatermarkModel watermark;
}

typedef ProtectedPlayerSurfaceBuilder = Widget Function(
  BuildContext context,
  ProtectedPlayerConfig config,
  void Function(VdoPlayerController controller) onControllerCreated,
  void Function(String errorMessage) onPlayerError,
);

/// Default production player builder using official VdoCipher Flutter SDK (`vdocipher_flutter ^2.9.0`).
/// - Online: Widevine/FairPlay streaming via server-issued OTP & playbackInfo (`allowAdbDebugging: false`).
/// - Offline: Widevine/FairPlay persistent encrypted local playback via `EmbedInfo.offline(mediaId)`.
/// - Placeholder (local dev only): Renders a verified security preview — NEVER plays unprotected video URLs.
Widget defaultProtectedPlayerSurfaceBuilder(
  BuildContext context,
  ProtectedPlayerConfig config,
  void Function(VdoPlayerController controller) onControllerCreated,
  void Function(String errorMessage) onPlayerError,
) {
  if (config.provider == 'VDOCIPHER') {
    final embedInfo = config.isOffline
        ? EmbedInfo.offline(
            mediaId: config.mediaId,
            embedInfoOptions: const EmbedInfoOptions(
              autoplay: true,
              allowAdbDebugging: false,
            ),
          )
        : EmbedInfo.streaming(
            otp: config.otp ?? '',
            playbackInfo: config.playbackInfo ?? '',
            embedInfoOptions: const EmbedInfoOptions(
              autoplay: true,
              allowAdbDebugging: false,
            ),
          );

    return VdoPlayer(
      embedInfo: embedInfo,
      controls: true,
      aspectRatio: 16 / 9,
      onPlayerCreated: onControllerCreated,
      onError: (VdoError err) {
        onPlayerError('DRM Player Error (${err.code}): ${err.message}');
      },
    );
  }

  // PLACEHOLDER adapter surface (local dev/staging before VDOCIPHER_API_SECRET is configured).
  // Deliberately never streams raw MP4/HLS URLs.
  return Container(
    key: const Key('placeholder_drm_surface'),
    color: const Color(0xFF0B1320),
    padding: const EdgeInsets.all(20),
    child: Center(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.verified_user_rounded, color: AppTheme.brandPrimary, size: 42),
          const SizedBox(height: 10),
          Text(
            config.isOffline
                ? 'وضع الاختبار المحلي — تشغيل أوفلاين مشفر (Placeholder DRM)'
                : 'وضع الاختبار المحلي — بث محمي بـ DRM (Placeholder DRM)',
            textAlign: TextAlign.center,
            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 13.5),
          ),
          const SizedBox(height: 6),
          Text(
            'Media ID: ${config.mediaId}',
            textDirection: TextDirection.ltr,
            style: TextStyle(
              color: Colors.white.withValues(alpha: 0.72),
              fontFamily: 'monospace',
              fontSize: 11,
            ),
          ),
        ],
      ),
    ),
  );
}

final protectedPlayerSurfaceBuilderProvider = Provider<ProtectedPlayerSurfaceBuilder>(
  (ref) => defaultProtectedPlayerSurfaceBuilder,
);

/// Configurable online session heartbeat interval (30s production default; overridable in tests).
final playbackHeartbeatIntervalProvider = Provider<Duration>(
  (ref) => const Duration(seconds: 30),
);

class ProtectedVideoPlayerScreen extends ConsumerStatefulWidget {
  const ProtectedVideoPlayerScreen({
    super.key,
    required this.lessonId,
    this.isOfflineMode = false,
  });

  final String lessonId;
  final bool isOfflineMode;

  @override
  ConsumerState<ProtectedVideoPlayerScreen> createState() => _ProtectedVideoPlayerScreenState();
}

class _ProtectedVideoPlayerScreenState extends ConsumerState<ProtectedVideoPlayerScreen>
    with WidgetsBindingObserver {
  bool _loading = true;
  String? _errorTitle;
  String? _errorMessage;
  String? _terminationReason;

  ProtectedPlayerConfig? _playerConfig;
  VdoPlayerController? _vdoController;
  Timer? _heartbeatTimer;
  StreamSubscription<ScreenSecurityEvent>? _securitySub;
  late final ScreenSecurityService _screenSecurity;
  late final ProtectedVideoRepository _videoRepo;

  bool _isScreenCaptured = false;
  bool _isAppBackgrounded = false;
  int _lastSyncedSeconds = 0;

  bool get _shouldBlackout => _isScreenCaptured || _isAppBackgrounded;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _screenSecurity = ref.read(screenSecurityServiceProvider);
    _videoRepo = ref.read(protectedVideoRepositoryProvider);
    unawaited(_initializeProtectedSession());
  }

  Future<void> _initializeProtectedSession() async {
    await _screenSecurity.enableProtectedPlaybackMode();

    _isScreenCaptured = await _screenSecurity.isScreenCaptured();
    _securitySub = _screenSecurity.events.listen(_handleScreenSecurityEvent);

    if (widget.isOfflineMode) {
      await _bootOfflinePlayback();
    } else {
      await _bootOnlinePlayback();
    }
  }

  Future<void> _bootOnlinePlayback() async {
    final repo = ref.read(protectedVideoRepositoryProvider);
    final s = AppStrings.of(context);
    try {
      final auth = await repo.authorizeOnlinePlayback(widget.lessonId);
      if (!mounted) return;

      final config = ProtectedPlayerConfig(
        isOffline: false,
        provider: auth.provider,
        mediaId: auth.mediaId,
        otp: auth.otp,
        playbackInfo: auth.playbackInfo,
        sessionId: auth.sessionId,
        expiresAt: auth.expiresAt,
        watermark: auth.watermark,
      );

      setState(() {
        _playerConfig = config;
        _loading = false;
      });

      unawaited(
        repo
            .recordWatermarkEvent(
              sessionId: auth.sessionId,
              eventType: 'RENDERED',
              metadata: {'mode': 'online', 'provider': auth.provider},
            )
            .catchError((Object _) {}),
      );

      if (_isScreenCaptured) {
        unawaited(_reportCaptureDetected('INITIAL_CAPTURE_ACTIVE'));
      }

      _startHeartbeat(auth.sessionId);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _errorTitle = s.isArabic ? 'تعذر منح صلاحية تشغيل المحاضرة' : 'Playback Authorization Denied';
        _errorMessage = e.localizedMessage(isArabic: s.isArabic);
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _errorTitle = s.isArabic ? 'تعذر بدء المشغل المحمي' : 'Unable to start protected player';
        _errorMessage = e.toString();
      });
    }
  }

  Future<void> _bootOfflinePlayback() async {
    final authState = ref.read(authControllerProvider);
    final studentId = authState.user?.id ?? '';
    final eligibility = await ref
        .read(offlineDownloadControllerProvider.notifier)
        .verifyOfflinePlaybackEligibility(
          lessonId: widget.lessonId,
          currentStudentId: studentId,
        );

    if (!mounted) return;

    if (!eligibility.allowed || eligibility.record == null) {
      final isAr = AppStrings.of(context).isArabic;
      setState(() {
        _loading = false;
        _errorTitle = isAr ? 'تعذر التشغيل بدون إنترنت' : 'Offline Playback Blocked';
        _errorMessage = isAr ? eligibility.reasonAr : eligibility.reasonEn;
      });
      return;
    }

    final rec = eligibility.record!;
    setState(() {
      _playerConfig = ProtectedPlayerConfig(
        isOffline: true,
        provider: rec.provider,
        mediaId: rec.mediaId,
        expiresAt: rec.expiresAt,
        watermark: rec.watermark,
      );
      _loading = false;
    });
  }

  void _startHeartbeat(String sessionId) {
    _heartbeatTimer?.cancel();
    final interval = ref.read(playbackHeartbeatIntervalProvider);
    _heartbeatTimer = Timer.periodic(interval, (_) {
      unawaited(_runHeartbeatCheck(sessionId));
    });
  }

  Future<void> _runHeartbeatCheck(String sessionId) async {
    final repo = ref.read(protectedVideoRepositoryProvider);
    try {
      final result = await repo.heartbeatSession(sessionId);
      if (!mounted) return;
      if (result.shouldTerminate) {
        await _terminatePlayback(result.reason ?? 'SESSION_TERMINATED');
        return;
      }
      await _syncProgressIfNeeded();
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.isDeviceSecurityBlock || e.isAccountBlocked || e.isEnrollmentBlocked) {
        await _terminatePlayback(e.code);
      }
    } catch (_) {
      // Transient network hiccup: keep current authorized window until next heartbeat or expiry.
    }
  }

  Future<void> _terminatePlayback(String reason) async {
    _heartbeatTimer?.cancel();
    final controller = _vdoController;
    _vdoController = null;
    if (controller != null) {
      await controller.pause().catchError((Object _) {});
    }
    if (!mounted) return;
    setState(() {
      _playerConfig = null;
      _terminationReason = reason;
    });
  }

  Future<void> _syncProgressIfNeeded() async {
    if (widget.isOfflineMode) return;
    final ctrl = _vdoController;
    if (ctrl == null) return;
    final posSec = ctrl.value.position.inSeconds;
    final durSec = ctrl.value.duration.inSeconds;
    if (posSec <= 0 || (posSec - _lastSyncedSeconds).abs() < 10) return;

    _lastSyncedSeconds = posSec;
    final pct = durSec > 0 ? ((posSec / durSec) * 100).round().clamp(0, 100) : 0;
    await _videoRepo
        .updateLessonProgress(
          lessonId: widget.lessonId,
          lastPositionSeconds: posSec,
          completionPercentage: pct,
        )
        .catchError((Object _) {});
  }

  void _handleScreenSecurityEvent(ScreenSecurityEvent event) {
    if (!mounted) return;
    switch (event.type) {
      case ScreenSecurityEventType.captureStateChanged:
        setState(() => _isScreenCaptured = event.isCaptured);
        if (event.isCaptured) {
          unawaited(_vdoController?.pause().catchError((Object _) {}));
          unawaited(_reportCaptureDetected('SCREEN_CAPTURE_ACTIVE'));
        }
      case ScreenSecurityEventType.screenshotTaken:
        unawaited(_reportCaptureDetected('SCREENSHOT_TAKEN'));
        final isAr = AppStrings.of(context).isArabic;
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            backgroundColor: AppTheme.dangerRed,
            content: Text(
              isAr
                  ? 'تنبيه أمني: محاولة التقاط لقطة شاشة مرصودة ومسجلة باسم حسابك.'
                  : 'Security warning: screenshot attempt detected and logged to your account.',
            ),
          ),
        );
      case ScreenSecurityEventType.appBackgroundStateChanged:
        setState(() => _isAppBackgrounded = event.isBackgrounded);
        if (event.isBackgrounded) {
          unawaited(_vdoController?.pause().catchError((Object _) {}));
        }
    }
  }

  Future<void> _reportCaptureDetected(String detail) async {
    final sessionId = _playerConfig?.sessionId;
    if (sessionId == null || widget.isOfflineMode) return;
    await ref
        .read(protectedVideoRepositoryProvider)
        .recordWatermarkEvent(
          sessionId: sessionId,
          eventType: 'CAPTURE_DETECTED',
          metadata: {'detail': detail},
        )
        .catchError((Object _) {});
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final backgrounded =
        state == AppLifecycleState.inactive ||
        state == AppLifecycleState.paused ||
        state == AppLifecycleState.hidden;
    if (mounted && _isAppBackgrounded != backgrounded) {
      setState(() => _isAppBackgrounded = backgrounded);
    }
    if (backgrounded) {
      unawaited(_vdoController?.pause().catchError((Object _) {}));
      unawaited(_syncProgressIfNeeded());
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _heartbeatTimer?.cancel();
    unawaited(_securitySub?.cancel());
    unawaited(_screenSecurity.disableProtectedPlaybackMode());
    unawaited(_syncProgressIfNeeded());
    final sessionId = _playerConfig?.sessionId;
    if (sessionId != null && !widget.isOfflineMode) {
      unawaited(_videoRepo.endSession(sessionId).catchError((Object _) {}));
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final surfaceBuilder = ref.watch(protectedPlayerSurfaceBuilderProvider);

    return Scaffold(
      backgroundColor: const Color(0xFF070B14),
      appBar: AppBar(
        backgroundColor: const Color(0xFF070B14),
        foregroundColor: Colors.white,
        title: Text(
          widget.isOfflineMode
              ? (s.isArabic ? 'المشغل المشفر (أوفلاين)' : 'Protected Offline Player')
              : (s.isArabic ? 'المشغل المحمي بـ DRM' : 'Protected DRM Player'),
        ),
        actions: [
          if (_playerConfig != null)
            Padding(
              padding: const EdgeInsetsDirectional.only(end: 12),
              child: Center(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(
                    color: AppTheme.brandPrimary.withValues(alpha: 0.22),
                    borderRadius: BorderRadius.circular(99),
                    border: Border.all(color: AppTheme.brandPrimary),
                  ),
                  child: Text(
                    _playerConfig!.isOffline ? 'OFFLINE DRM' : 'LIVE DRM',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 10.5,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ),
            ),
        ],
      ),
      body: SafeArea(
        child: _buildBody(context, s, surfaceBuilder),
      ),
    );
  }

  Widget _buildBody(
    BuildContext context,
    AppStrings s,
    ProtectedPlayerSurfaceBuilder surfaceBuilder,
  ) {
    if (_loading) {
      return Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const CircularProgressIndicator(color: AppTheme.brandPrimary),
            const SizedBox(height: 16),
            Text(
              s.isArabic
                  ? 'جاري التحقق من صلاحية الحساب والاشتراك والجهاز...'
                  : 'Verifying account, enrollment, and bound device...',
              style: const TextStyle(color: Colors.white70),
            ),
          ],
        ),
      );
    }

    if (_terminationReason != null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Card(
            color: const Color(0xFF1E1B24),
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.gpp_bad_rounded, color: AppTheme.dangerRed, size: 52),
                  const SizedBox(height: 14),
                  Text(
                    s.isArabic ? 'تم إيقاف جلسة المشاهدة فوراً' : 'Playback Session Terminated',
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    s.isArabic
                        ? 'أوقف السيرفر جلسة التشغيل الحالية لانتهاء الصلاحية أو إلغاء الاشتراك أو فتح جلسة أخرى.'
                        : 'The server terminated this playback session due to revoked entitlement or concurrent login.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white70, height: 1.5),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    _terminationReason!,
                    textDirection: TextDirection.ltr,
                    style: const TextStyle(
                      color: Color(0xFFFCA5A5),
                      fontFamily: 'monospace',
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                  const SizedBox(height: 18),
                  FilledButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    child: Text(s.isArabic ? 'العودة' : 'Go Back'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    if (_errorMessage != null || _playerConfig == null) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Card(
            color: const Color(0xFF151C28),
            child: Padding(
              padding: const EdgeInsets.all(22),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.lock_outline_rounded, color: Color(0xFFF59E0B), size: 48),
                  const SizedBox(height: 12),
                  Text(
                    _errorTitle ?? (s.isArabic ? 'تعذر التشغيل' : 'Playback Unavailable'),
                    textAlign: TextAlign.center,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 17,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 10),
                  Text(
                    _errorMessage ?? s.emptyState,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white70, height: 1.55),
                  ),
                  const SizedBox(height: 18),
                  FilledButton(
                    onPressed: () => Navigator.of(context).maybePop(),
                    child: Text(s.isArabic ? 'العودة للمحاضرة' : 'Back to Lesson'),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    final config = _playerConfig!;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        // 16:9 Protected Video Surface + Moving Watermark + Instant Security Blackout Shield
        AspectRatio(
          aspectRatio: 16 / 9,
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (!_shouldBlackout)
                surfaceBuilder(
                  context,
                  config,
                  (controller) {
                    _vdoController = controller;
                  },
                  (errMsg) {
                    if (!mounted) return;
                    setState(() {
                      _errorTitle = s.isArabic ? 'خطأ في مشغل الـ DRM' : 'DRM Player Error';
                      _errorMessage = errMsg;
                    });
                  },
                ),

              // Dynamic moving student-specific watermark (ALWAYS rendered over online & offline playback)
              if (!_shouldBlackout)
                DynamicWatermarkOverlay(
                  watermark: config.watermark,
                ),

              // Opaque Blackout Curtain whenever screen recording / AirPlay / backgrounding is active
              if (_shouldBlackout)
                Container(
                  key: const Key('security_blackout_curtain'),
                  color: Colors.black,
                  padding: const EdgeInsets.all(20),
                  child: Column(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      const Icon(Icons.videocam_off_rounded, color: AppTheme.dangerRed, size: 46),
                      const SizedBox(height: 12),
                      Text(
                        s.isArabic
                            ? 'تم حجب العرض مؤقتاً لحماية المحاضرة'
                            : 'Protected Video Obscured',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 16,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        _isScreenCaptured
                            ? (s.isArabic
                                ? 'يرجى إيقاف تسجيل الشاشة أو مشاركة العرض الخارجي لاستئناف المشاهدة.'
                                : 'Stop screen recording or external screen mirroring to resume playback.')
                            : (s.isArabic
                                ? 'تم إخفاء المحتوى أثناء انتقال التطبيق للخلفية.'
                                : 'Content hidden while app is inactive.'),
                        textAlign: TextAlign.center,
                        style: const TextStyle(color: Colors.white70, fontSize: 12.5),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),

        // Security Telemetry & Session Information Strip
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(
                  color: const Color(0xFF111827),
                  borderRadius: BorderRadius.circular(14),
                  border: Border.all(color: Colors.white12),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const Icon(Icons.shield_rounded, color: AppTheme.brandPrimary, size: 18),
                        const SizedBox(width: 8),
                        Text(
                          s.isArabic ? 'حماية المحتوى نشطة' : 'Content Protection Active',
                          style: const TextStyle(
                            color: Colors.white,
                            fontWeight: FontWeight.w800,
                            fontSize: 13.5,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      s.isArabic
                          ? 'هذه المحاضرة مشفرة عبر Widevine/FairPlay DRM ومربوطة ببيانات حسابك وجهازك الموثق. أي محاولة تصوير أو تسجيل يتم تسجيلها.'
                          : 'This lecture is DRM-encrypted and bound to your verified student account and device.',
                      style: const TextStyle(color: Colors.white70, fontSize: 12, height: 1.5),
                    ),
                    const SizedBox(height: 10),
                    Wrap(
                      spacing: 8,
                      runSpacing: 6,
                      children: [
                        _SecurityTag(label: 'ID: ${config.watermark.studentCode}'),
                        _SecurityTag(label: 'Tag: ${config.watermark.sessionTag}'),
                        _SecurityTag(label: 'DRM: ${config.provider}'),
                        if (config.expiresAt != null)
                          _SecurityTag(
                            label:
                                'Exp: ${config.expiresAt!.toLocal().toString().substring(0, 16)}',
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _SecurityTag extends StatelessWidget {
  const _SecurityTag({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        label,
        textDirection: TextDirection.ltr,
        style: const TextStyle(
          color: Colors.white70,
          fontSize: 11,
          fontFamily: 'monospace',
        ),
      ),
    );
  }
}
