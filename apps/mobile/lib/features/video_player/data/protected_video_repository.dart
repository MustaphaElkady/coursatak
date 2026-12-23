import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/networking/api_client.dart';
import '../../../shared/models/drm_models.dart';
import '../../../shared/services/core_providers.dart';

class ProtectedVideoRepository {
  ProtectedVideoRepository(this._api);

  final ApiClient _api;

  Future<OnlinePlaybackAuthModel> authorizeOnlinePlayback(String lessonId) =>
      _api.post<OnlinePlaybackAuthModel>(
        '/video/lessons/$lessonId/online-authorization',
        parser: (json) => OnlinePlaybackAuthModel.fromJson(json as Map<String, dynamic>),
      );

  Future<HeartbeatResult> heartbeatSession(String sessionId) => _api.post<HeartbeatResult>(
        '/video/sessions/$sessionId/heartbeat',
        parser: (json) => HeartbeatResult.fromJson(json as Map<String, dynamic>),
      );

  Future<void> endSession(String sessionId) async {
    await _api.post<bool>(
      '/video/sessions/$sessionId/end',
      parser: (_) => true,
    );
  }

  Future<void> recordWatermarkEvent({
    required String sessionId,
    required String eventType,
    Map<String, dynamic> metadata = const {},
  }) async {
    await _api.post<bool>(
      '/video/sessions/$sessionId/watermark-events',
      data: {
        'eventType': eventType,
        'metadata': metadata,
      },
      parser: (_) => true,
    );
  }

  Future<void> updateLessonProgress({
    required String lessonId,
    required int lastPositionSeconds,
    required int completionPercentage,
  }) async {
    await _api.put<bool>(
      '/lessons/$lessonId/progress',
      data: {
        'lastPositionSeconds': lastPositionSeconds,
        'completionPercentage': completionPercentage.clamp(0, 100),
      },
      parser: (_) => true,
    );
  }

  Future<OfflineLicenseAuthModel> requestOfflineLicense(String lessonId) =>
      _api.post<OfflineLicenseAuthModel>(
        '/offline-licenses/request',
        data: {'lessonId': lessonId},
        parser: (json) => OfflineLicenseAuthModel.fromJson(json as Map<String, dynamic>),
      );

  Future<void> confirmOfflineDownload({
    required String licenseId,
    int? fileSizeBytes,
  }) async {
    await _api.post<bool>(
      '/offline-licenses/$licenseId/confirm-download',
      data: {
        if (fileSizeBytes != null) 'fileSizeBytes': fileSizeBytes,
      },
      parser: (_) => true,
    );
  }

  Future<OfflineLicenseAuthModel> renewOfflineLicense(String licenseId) =>
      _api.post<OfflineLicenseAuthModel>(
        '/offline-licenses/$licenseId/renew',
        parser: (json) => OfflineLicenseAuthModel.fromJson(json as Map<String, dynamic>),
      );

  Future<List<OfflineSyncItemResult>> syncOfflineLicenses(List<String> licenseIds) =>
      _api.post<List<OfflineSyncItemResult>>(
        '/offline-licenses/sync',
        data: {'licenseIds': licenseIds},
        parser: (json) {
          final map = json as Map<String, dynamic>;
          final list = (map['licenses'] as List<dynamic>?) ?? const [];
          return list
              .map((e) => OfflineSyncItemResult.fromJson(e as Map<String, dynamic>))
              .toList();
        },
      );
}

final protectedVideoRepositoryProvider = Provider<ProtectedVideoRepository>(
  (ref) => ProtectedVideoRepository(ref.watch(apiClientProvider)),
);
