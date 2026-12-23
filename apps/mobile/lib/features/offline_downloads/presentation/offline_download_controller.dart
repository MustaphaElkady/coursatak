import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/networking/api_exception.dart';
import '../../../core/security/device_identity_service.dart';
import '../../../core/storage/secure_storage_service.dart';
import '../../../shared/models/drm_models.dart';
import '../../../shared/services/core_providers.dart';
import '../../video_player/data/protected_video_repository.dart';
import '../data/drm_download_bridge.dart';

class OfflinePlaybackEligibility {
  const OfflinePlaybackEligibility({
    required this.allowed,
    this.record,
    this.reasonCode,
    this.reasonAr,
    this.reasonEn,
  });

  final bool allowed;
  final OfflineEntitlementRecord? record;
  final String? reasonCode;
  final String? reasonAr;
  final String? reasonEn;
}

class OfflineDownloadState {
  const OfflineDownloadState({
    this.records = const [],
    this.isLoaded = false,
    this.isSyncing = false,
    this.busyLessonId,
    this.lastSyncedAt,
    this.errorMessage,
  });

  final List<OfflineEntitlementRecord> records;
  final bool isLoaded;
  final bool isSyncing;
  final String? busyLessonId;
  final DateTime? lastSyncedAt;
  final String? errorMessage;

  OfflineEntitlementRecord? recordForLesson(String lessonId) {
    for (final rec in records) {
      if (rec.lessonId == lessonId) return rec;
    }
    return null;
  }

  OfflineDownloadState copyWith({
    List<OfflineEntitlementRecord>? records,
    bool? isLoaded,
    bool? isSyncing,
    String? busyLessonId,
    bool clearBusyLesson = false,
    DateTime? lastSyncedAt,
    String? errorMessage,
    bool clearError = false,
  }) =>
      OfflineDownloadState(
        records: records ?? this.records,
        isLoaded: isLoaded ?? this.isLoaded,
        isSyncing: isSyncing ?? this.isSyncing,
        busyLessonId: clearBusyLesson ? null : (busyLessonId ?? this.busyLessonId),
        lastSyncedAt: lastSyncedAt ?? this.lastSyncedAt,
        errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
      );
}

class OfflineDownloadController extends StateNotifier<OfflineDownloadState> {
  OfflineDownloadController({
    required ProtectedVideoRepository repository,
    required SecureStorageService secureStorage,
    required DeviceIdentityService deviceIdentity,
    required DrmDownloadBridge downloadBridge,
  })  : _repository = repository,
        _secureStorage = secureStorage,
        _deviceIdentity = deviceIdentity,
        _downloadBridge = downloadBridge,
        super(const OfflineDownloadState()) {
    _bridgeSub = _downloadBridge.events.listen(_onBridgeEvent);
    unawaited(loadLocalEntitlements());
  }

  final ProtectedVideoRepository _repository;
  final SecureStorageService _secureStorage;
  final DeviceIdentityService _deviceIdentity;
  final DrmDownloadBridge _downloadBridge;
  StreamSubscription<DrmDownloadEvent>? _bridgeSub;

  Future<void> loadLocalEntitlements() async {
    final raw = await _secureStorage.readOfflineEntitlementsJson();
    if (raw == null || raw.isEmpty) {
      state = state.copyWith(records: const [], isLoaded: true);
      return;
    }
    try {
      final decoded = jsonDecode(raw) as List<dynamic>;
      final list = decoded
          .map((e) => OfflineEntitlementRecord.fromJson(e as Map<String, dynamic>))
          .toList();
      state = state.copyWith(records: list, isLoaded: true);
    } catch (_) {
      // Corrupted local store fails closed rather than granting invalid offline playback.
      await _secureStorage.clearOfflineEntitlements();
      state = state.copyWith(records: const [], isLoaded: true);
    }
  }

  Future<void> _persist(List<OfflineEntitlementRecord> records) async {
    final encoded = jsonEncode(records.map((e) => e.toJson()).toList());
    await _secureStorage.saveOfflineEntitlementsJson(encoded);
  }

  void _onBridgeEvent(DrmDownloadEvent event) {
    final idx = state.records.indexWhere((r) => r.mediaId == event.mediaId);
    if (idx == -1) return;

    final current = state.records[idx];
    if (event.kind == DrmDownloadEventKind.deleted) {
      final next = [...state.records]..removeAt(idx);
      state = state.copyWith(records: next);
      unawaited(_persist(next));
      return;
    }

    final nextLocalState = switch (event.kind) {
      DrmDownloadEventKind.queued => LocalDownloadState.queued,
      DrmDownloadEventKind.progress => LocalDownloadState.downloading,
      DrmDownloadEventKind.completed => LocalDownloadState.completed,
      DrmDownloadEventKind.failed => LocalDownloadState.failed,
      DrmDownloadEventKind.deleted => LocalDownloadState.revoked,
    };

    final updated = current.copyWith(
      localState: nextLocalState,
      downloadPercent: event.percent,
      status: nextLocalState == LocalDownloadState.completed ? 'ACTIVE' : current.status,
      errorMessage: event.errorMessage,
    );
    final next = [...state.records]..[idx] = updated;
    state = state.copyWith(records: next);
    unawaited(_persist(next));

    if (nextLocalState == LocalDownloadState.completed) {
      unawaited(
        _repository.confirmOfflineDownload(licenseId: current.licenseId).catchError((Object _) {}),
      );
    }
  }

  /// Requests a 3-gate verified persistent DRM license and starts encrypted offline download.
  Future<OfflineEntitlementRecord> startDownload({
    required String lessonId,
    required String lessonTitleAr,
    required String courseId,
    required String studentId,
  }) async {
    state = state.copyWith(busyLessonId: lessonId, clearError: true);
    try {
      final appInstanceId = await _deviceIdentity.getOrCreateAppInstanceId();
      final auth = await _repository.requestOfflineLicense(lessonId);

      final isPlaceholder = !auth.isVdoCipher;
      final initialRecord = OfflineEntitlementRecord(
        licenseId: auth.licenseId,
        lessonId: lessonId,
        lessonTitleAr: lessonTitleAr,
        courseId: courseId,
        mediaId: auth.mediaId,
        provider: auth.provider,
        studentId: studentId,
        appInstanceId: appInstanceId,
        status: isPlaceholder ? 'ACTIVE' : auth.status,
        localState: isPlaceholder ? LocalDownloadState.completed : LocalDownloadState.queued,
        downloadPercent: isPlaceholder ? 100 : 0,
        expiresAt: auth.expiresAt,
        watermark: auth.watermark,
        lastSyncedAt: DateTime.now().toUtc(),
      );

      final next = [
        ...state.records.where((r) => r.lessonId != lessonId),
        initialRecord,
      ];
      state = state.copyWith(records: next, clearBusyLesson: true);
      await _persist(next);

      if (isPlaceholder) {
        await _repository.confirmOfflineDownload(licenseId: auth.licenseId);
      } else {
        await _downloadBridge.enqueueDownload(
          otp: auth.otp,
          playbackInfo: auth.playbackInfo,
          mediaId: auth.mediaId,
        );
      }
      return initialRecord;
    } on ApiException catch (e) {
      state = state.copyWith(clearBusyLesson: true, errorMessage: e.messageAr);
      rethrow;
    } catch (e) {
      state = state.copyWith(clearBusyLesson: true, errorMessage: e.toString());
      rethrow;
    }
  }

  /// Reconnect sync: validates every local offline entitlement against authoritative server state
  /// and purges revoked/expired/mismatched encrypted media locally.
  Future<int> syncOnReconnect({required String currentStudentId}) async {
    if (!state.isLoaded) {
      await loadLocalEntitlements();
    }
    if (state.records.isEmpty) return 0;

    state = state.copyWith(isSyncing: true, clearError: true);
    var purgedCount = 0;
    try {
      final currentAppInstanceId = await _deviceIdentity.getOrCreateAppInstanceId();
      final validForSync = <OfflineEntitlementRecord>[];

      // Immediately purge any stale record belonging to a different student or installation.
      for (final rec in state.records) {
        if (rec.studentId != currentStudentId || rec.appInstanceId != currentAppInstanceId) {
          await _downloadBridge.removeDownload(rec.mediaId);
          purgedCount += 1;
        } else {
          validForSync.add(rec);
        }
      }

      if (validForSync.isEmpty) {
        state = state.copyWith(
          records: const [],
          isSyncing: false,
          lastSyncedAt: DateTime.now().toUtc(),
        );
        await _persist(const []);
        return purgedCount;
      }

      final syncItems = await _repository.syncOfflineLicenses(
        validForSync.map((e) => e.licenseId).toList(),
      );
      final byId = {for (final item in syncItems) item.licenseId: item};

      final surviving = <OfflineEntitlementRecord>[];
      for (final rec in validForSync) {
        final serverItem = byId[rec.licenseId];
        if (serverItem == null) {
          surviving.add(rec);
          continue;
        }
        if (serverItem.mustDeleteLocalMedia || serverItem.status == 'REVOKED') {
          await _downloadBridge.removeDownload(rec.mediaId);
          purgedCount += 1;
        } else {
          surviving.add(
            rec.copyWith(
              status: serverItem.status,
              expiresAt: serverItem.expiresAt,
              localState: serverItem.status == 'EXPIRED'
                  ? LocalDownloadState.expired
                  : rec.localState,
              lastSyncedAt: DateTime.now().toUtc(),
            ),
          );
        }
      }

      state = state.copyWith(
        records: surviving,
        isSyncing: false,
        lastSyncedAt: DateTime.now().toUtc(),
      );
      await _persist(surviving);
      return purgedCount;
    } catch (e) {
      state = state.copyWith(isSyncing: false, errorMessage: e.toString());
      return purgedCount;
    }
  }

  /// Renews an offline license online (enforces full 3-gate revalidation).
  Future<void> renewLicense(String licenseId) async {
    final idx = state.records.indexWhere((r) => r.licenseId == licenseId);
    if (idx == -1) return;
    final current = state.records[idx];

    state = state.copyWith(busyLessonId: current.lessonId, clearError: true);
    try {
      final renewed = await _repository.renewOfflineLicense(licenseId);
      final updated = current.copyWith(
        status: renewed.status,
        expiresAt: renewed.expiresAt,
        watermark: renewed.watermark,
        localState: renewed.isVdoCipher
            ? LocalDownloadState.queued
            : LocalDownloadState.completed,
        lastSyncedAt: DateTime.now().toUtc(),
      );
      final next = [...state.records]..[idx] = updated;
      state = state.copyWith(records: next, clearBusyLesson: true);
      await _persist(next);

      if (renewed.isVdoCipher) {
        await _downloadBridge.enqueueDownload(
          otp: renewed.otp,
          playbackInfo: renewed.playbackInfo,
          mediaId: renewed.mediaId,
        );
      }
    } catch (e) {
      state = state.copyWith(clearBusyLesson: true, errorMessage: e.toString());
      rethrow;
    }
  }

  Future<void> deleteLocalDownload(String licenseId) async {
    final idx = state.records.indexWhere((r) => r.licenseId == licenseId);
    if (idx == -1) return;
    final rec = state.records[idx];
    await _downloadBridge.removeDownload(rec.mediaId);
    final next = [...state.records]..removeAt(idx);
    state = state.copyWith(records: next);
    await _persist(next);
  }

  /// Purges ALL local offline media & secure entitlements (called on logout or security ban).
  Future<void> purgeAllLocalDownloads() async {
    for (final rec in state.records) {
      await _downloadBridge.removeDownload(rec.mediaId);
    }
    await _secureStorage.clearOfflineEntitlements();
    state = state.copyWith(records: const []);
  }

  /// Local offline eligibility check executed BEFORE mounting offline DRM playback.
  /// Works completely offline without network access.
  Future<OfflinePlaybackEligibility> verifyOfflinePlaybackEligibility({
    required String lessonId,
    required String currentStudentId,
  }) async {
    if (!state.isLoaded) {
      await loadLocalEntitlements();
    }
    final rec = state.recordForLesson(lessonId);
    if (rec == null) {
      return const OfflinePlaybackEligibility(
        allowed: false,
        reasonCode: 'OFFLINE_NOT_DOWNLOADED',
        reasonAr: 'هذه المحاضرة غير محملة محلياً على هذا الجهاز.',
        reasonEn: 'This lecture is not downloaded locally on this device.',
      );
    }

    final currentAppInstanceId = await _deviceIdentity.getOrCreateAppInstanceId();
    if (rec.studentId != currentStudentId || rec.appInstanceId != currentAppInstanceId) {
      return const OfflinePlaybackEligibility(
        allowed: false,
        reasonCode: ApiErrorCodes.deviceNotBound,
        reasonAr: 'ترخيص التحميل غير مرتبط بهذا الحساب أو هذا التثبيت.',
        reasonEn: 'Offline license is not bound to this student account or installation.',
      );
    }

    if (rec.isRevoked) {
      return const OfflinePlaybackEligibility(
        allowed: false,
        reasonCode: ApiErrorCodes.offlineLicenseRevoked,
        reasonAr: 'تم إلغاء ترخيص المشاهدة بدون إنترنت لهذه المحاضرة.',
        reasonEn: 'Offline DRM license has been revoked.',
      );
    }

    if (rec.localState != LocalDownloadState.completed) {
      return const OfflinePlaybackEligibility(
        allowed: false,
        reasonCode: 'OFFLINE_DOWNLOAD_INCOMPLETE',
        reasonAr: 'لم يكتمل تحميل المحاضرة المشفرة بعد.',
        reasonEn: 'Encrypted lecture download has not completed yet.',
      );
    }

    if (rec.isExpired || await _downloadBridge.isMediaExpired(rec.mediaId)) {
      return OfflinePlaybackEligibility(
        allowed: false,
        record: rec,
        reasonCode: ApiErrorCodes.offlineLicenseExpired,
        reasonAr:
            'انتهت صلاحية الترخيص الأوفلاين. يرجى الاتصال بالإنترنت لتجديد الترخيص والاستمرار في المشاهدة.',
        reasonEn:
            'Offline DRM license expired. Reconnect to the internet to renew playback rights.',
      );
    }

    if (!rec.watermark.hasValidFields) {
      return const OfflinePlaybackEligibility(
        allowed: false,
        reasonCode: 'WATERMARK_METADATA_INVALID',
        reasonAr: 'تعذر التحقق من بيانات العلامة المائية الموقعة محلياً.',
        reasonEn: 'Local signed watermark entitlement metadata is missing or invalid.',
      );
    }

    return OfflinePlaybackEligibility(allowed: true, record: rec);
  }

  @override
  void dispose() {
    unawaited(_bridgeSub?.cancel());
    super.dispose();
  }
}

final offlineDownloadControllerProvider =
    StateNotifierProvider<OfflineDownloadController, OfflineDownloadState>(
  (ref) => OfflineDownloadController(
    repository: ref.watch(protectedVideoRepositoryProvider),
    secureStorage: ref.watch(secureStorageProvider),
    deviceIdentity: ref.watch(deviceIdentityServiceProvider),
    downloadBridge: ref.watch(drmDownloadBridgeProvider),
  ),
);
