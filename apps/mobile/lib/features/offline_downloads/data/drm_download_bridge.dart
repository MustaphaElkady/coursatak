import 'dart:async';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:vdocipher_flutter/vdocipher_flutter.dart';

enum DrmDownloadEventKind {
  queued,
  progress,
  completed,
  failed,
  deleted,
}

class DrmDownloadEvent {
  const DrmDownloadEvent({
    required this.mediaId,
    required this.kind,
    this.percent = 0,
    this.errorMessage,
  });

  final String mediaId;
  final DrmDownloadEventKind kind;
  final int percent;
  final String? errorMessage;
}

/// Provider-agnostic offline DRM download bridge so VdoCipher SDK can be swapped or faked in tests.
abstract class DrmDownloadBridge {
  Stream<DrmDownloadEvent> get events;

  Future<void> enqueueDownload({
    required String otp,
    required String playbackInfo,
    required String mediaId,
  });

  Future<void> removeDownload(String mediaId);
  Future<void> stopDownload(String mediaId);
  Future<void> resumeDownload(String mediaId);

  /// Queries native DRM license expiration when supported (Android Widevine); returns false on iOS
  /// where expiration is enforced by FairPlay + local signed entitlement timestamp + reconnect sync.
  Future<bool> isMediaExpired(String mediaId);

  void dispose();
}

/// Official vdocipher_flutter 2.9.0 offline DRM download bridge (Widevine on Android, FairPlay on iOS).
class VdoCipherDownloadBridge implements DrmDownloadBridge, EventListener {
  VdoCipherDownloadBridge() {
    _attachListenerIfSupported();
  }

  final _controller = StreamController<DrmDownloadEvent>.broadcast();
  VdoDownloadManager? _manager;

  bool get _isNativeMobile => !kIsWeb && (Platform.isAndroid || Platform.isIOS);

  VdoDownloadManager? _resolveManager() {
    if (!_isNativeMobile) return null;
    _manager ??= VdoDownloadManager.getInstance() as VdoDownloadManager;
    return _manager;
  }

  void _attachListenerIfSupported() {
    if (!_isNativeMobile) return;
    try {
      _resolveManager()?.addDownloadEventListener(this);
    } on MissingPluginException {
      // Safe no-op in non-mobile/test environments.
    }
  }

  @override
  Stream<DrmDownloadEvent> get events => _controller.stream;

  @override
  Future<void> enqueueDownload({
    required String otp,
    required String playbackInfo,
    required String mediaId,
  }) async {
    final manager = _resolveManager();
    if (manager == null) {
      throw UnsupportedError('Native DRM downloads require Android or iOS.');
    }

    final completer = Completer<DownloadOptions>();
    final optionsDownloader = OptionsDownloader();
    optionsDownloader.downloadOptionsWithOtp(
      otp,
      playbackInfo,
      null,
      (DownloadOptions options) {
        if (!completer.isCompleted) {
          completer.complete(options);
        }
      },
      (VdoError error) {
        if (!completer.isCompleted) {
          completer.completeError(
            StateError('VdoCipher download options error (${error.code}): ${error.message}'),
          );
        }
      },
    );

    final options = await completer.future.timeout(const Duration(seconds: 30));
    if (options.allVideo.isEmpty) {
      throw StateError('No downloadable DRM video tracks available for mediaId=$mediaId.');
    }

    // Pick balanced student-friendly bitrate (middle track when >= 3 tracks, otherwise highest <= 720p)
    var videoIdx = 0;
    for (var i = 0; i < options.allVideo.length; i++) {
      final h = options.allVideo[i].height ?? 0;
      if (h > 0 && h <= 720) {
        videoIdx = i;
      }
    }
    final audioIdx = options.allAudio.isNotEmpty ? 0 : -1;

    final selections = DownloadSelections(options, videoIdx, audioIdx);
    final request = DownloadRequest(selections);
    manager.enqueue(request);
  }

  @override
  Future<void> removeDownload(String mediaId) async {
    try {
      _resolveManager()?.remove(mediaId);
    } on MissingPluginException {
      // Safe no-op outside mobile host.
    }
  }

  @override
  Future<void> stopDownload(String mediaId) async {
    try {
      _resolveManager()?.stopDownload(mediaId);
    } on MissingPluginException {
      // Safe no-op outside mobile host.
    }
  }

  @override
  Future<void> resumeDownload(String mediaId) async {
    try {
      _resolveManager()?.resumeDownload(mediaId);
    } on MissingPluginException {
      // Safe no-op outside mobile host.
    }
  }

  @override
  Future<bool> isMediaExpired(String mediaId) async {
    if (!_isNativeMobile || Platform.isIOS) {
      return false;
    }
    try {
      final manager = _resolveManager();
      if (manager == null) return false;
      final statuses = await manager.query(Query().filterByMediaId([mediaId]));
      if (statuses.isEmpty) return false;
      final expired = await statuses.first.isExpired();
      return expired ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  @override
  void onQueued(String mediaId, DownloadStatus downloadStatus) {
    _controller.add(
      DrmDownloadEvent(
        mediaId: mediaId,
        kind: DrmDownloadEventKind.queued,
        percent: downloadStatus.downloadPercent ?? 0,
      ),
    );
  }

  @override
  void onChanged(String mediaId, DownloadStatus downloadStatus) {
    _controller.add(
      DrmDownloadEvent(
        mediaId: mediaId,
        kind: DrmDownloadEventKind.progress,
        percent: downloadStatus.downloadPercent ?? 0,
      ),
    );
  }

  @override
  void onCompleted(String mediaId, DownloadStatus downloadStatus) {
    _controller.add(
      DrmDownloadEvent(
        mediaId: mediaId,
        kind: DrmDownloadEventKind.completed,
        percent: 100,
      ),
    );
  }

  @override
  void onFailed(String mediaId, DownloadStatus downloadStatus) {
    _controller.add(
      DrmDownloadEvent(
        mediaId: mediaId,
        kind: DrmDownloadEventKind.failed,
        percent: downloadStatus.downloadPercent ?? 0,
        errorMessage: downloadStatus.reasonDescription ?? 'Download failed (${downloadStatus.reason})',
      ),
    );
  }

  @override
  void onDeleted(String mediaId) {
    _controller.add(
      DrmDownloadEvent(
        mediaId: mediaId,
        kind: DrmDownloadEventKind.deleted,
      ),
    );
  }

  @override
  void dispose() {
    if (_isNativeMobile) {
      try {
        _manager?.removeDownloadEventListener(this);
      } on MissingPluginException {
        // Ignore in non-native environments.
      }
    }
    unawaited(_controller.close());
  }
}

final drmDownloadBridgeProvider = Provider<DrmDownloadBridge>((ref) {
  final bridge = VdoCipherDownloadBridge();
  ref.onDispose(bridge.dispose);
  return bridge;
});
