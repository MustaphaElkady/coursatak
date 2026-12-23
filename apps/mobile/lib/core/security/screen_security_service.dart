import 'dart:async';

import 'package:flutter/services.dart';

enum ScreenSecurityEventType {
  captureStateChanged,
  screenshotTaken,
  appBackgroundStateChanged,
}

class ScreenSecurityEvent {
  const ScreenSecurityEvent({
    required this.type,
    this.isCaptured = false,
    this.isBackgrounded = false,
  });

  final ScreenSecurityEventType type;
  final bool isCaptured;
  final bool isBackgrounded;
}

class DeviceIntegritySignals {
  const DeviceIntegritySignals({
    this.isDebuggerAttached = false,
    this.isEmulator = false,
    this.hasRootIndicators = false,
  });

  final bool isDebuggerAttached;
  final bool isEmulator;
  final bool hasRootIndicators;

  bool get hasRiskSignal => isDebuggerAttached || isEmulator || hasRootIndicators;

  Map<String, dynamic> toJson() => {
        'isDebuggerAttached': isDebuggerAttached,
        'isEmulator': isEmulator,
        'hasRootIndicators': hasRootIndicators,
      };
}

/// Native screen capture & privacy protection bridge.
/// - Android: WindowManager.LayoutParams.FLAG_SECURE + API 34+ ScreenCaptureCallback
/// - iOS: UIScreen.capturedDidChangeNotification + userDidTakeScreenshotNotification + privacy curtain
abstract class ScreenSecurityBridge {
  Future<void> setProtectionEnabled(bool enabled);
  Future<bool> isScreenCaptured();
  Future<DeviceIntegritySignals> inspectIntegritySignals();
  Stream<ScreenSecurityEvent> get events;
}

class MethodChannelScreenSecurityBridge implements ScreenSecurityBridge {
  static const _methodChannel = MethodChannel('com.coursatak.app/screen_security');
  static const _eventChannel = EventChannel('com.coursatak.app/screen_security_events');

  Stream<ScreenSecurityEvent>? _broadcastStream;

  @override
  Future<void> setProtectionEnabled(bool enabled) async {
    try {
      await _methodChannel.invokeMethod<void>('setProtectionEnabled', {'enabled': enabled});
    } on MissingPluginException {
      // Safe no-op in non-mobile/unit-test environments.
    } on PlatformException {
      // Ignore transient platform channel errors; Flutter-level blackout remains active.
    }
  }

  @override
  Future<bool> isScreenCaptured() async {
    try {
      final res = await _methodChannel.invokeMethod<bool>('isScreenCaptured');
      return res ?? false;
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }

  @override
  Future<DeviceIntegritySignals> inspectIntegritySignals() async {
    try {
      final raw = await _methodChannel.invokeMapMethod<String, dynamic>('inspectIntegritySignals');
      if (raw == null) return const DeviceIntegritySignals();
      return DeviceIntegritySignals(
        isDebuggerAttached: (raw['isDebuggerAttached'] as bool?) ?? false,
        isEmulator: (raw['isEmulator'] as bool?) ?? false,
        hasRootIndicators: (raw['hasRootIndicators'] as bool?) ?? false,
      );
    } on MissingPluginException {
      return const DeviceIntegritySignals();
    } on PlatformException {
      return const DeviceIntegritySignals();
    }
  }

  @override
  Stream<ScreenSecurityEvent> get events {
    _broadcastStream ??= _eventChannel.receiveBroadcastStream().map((dynamic raw) {
      if (raw is Map) {
        final typeStr = raw['type']?.toString() ?? '';
        switch (typeStr) {
          case 'captureStateChanged':
            return ScreenSecurityEvent(
              type: ScreenSecurityEventType.captureStateChanged,
              isCaptured: (raw['isCaptured'] as bool?) ?? false,
            );
          case 'screenshotTaken':
            return const ScreenSecurityEvent(type: ScreenSecurityEventType.screenshotTaken);
          case 'appBackgroundStateChanged':
            return ScreenSecurityEvent(
              type: ScreenSecurityEventType.appBackgroundStateChanged,
              isBackgrounded: (raw['isBackgrounded'] as bool?) ?? false,
            );
        }
      }
      return const ScreenSecurityEvent(
        type: ScreenSecurityEventType.captureStateChanged,
        isCaptured: false,
      );
    }).handleError((Object _) {
      // Prevent uncaught platform stream errors in widget/desktop test runs.
    }).asBroadcastStream();
    return _broadcastStream!;
  }
}

class ScreenSecurityService {
  ScreenSecurityService(this._bridge);

  final ScreenSecurityBridge _bridge;

  Future<void> enableProtectedPlaybackMode() => _bridge.setProtectionEnabled(true);
  Future<void> disableProtectedPlaybackMode() => _bridge.setProtectionEnabled(false);
  Future<bool> isScreenCaptured() => _bridge.isScreenCaptured();
  Future<DeviceIntegritySignals> inspectIntegritySignals() => _bridge.inspectIntegritySignals();
  Stream<ScreenSecurityEvent> get events => _bridge.events;
}
