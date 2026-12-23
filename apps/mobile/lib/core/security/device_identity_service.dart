import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:equatable/equatable.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import '../config/app_config.dart';
import '../storage/secure_storage_service.dart';

class NativeDeviceMetadata extends Equatable {
  const NativeDeviceMetadata({
    required this.platform,
    required this.deviceManufacturer,
    required this.deviceModel,
    required this.osVersion,
    this.vendorSignal,
  });

  final String platform; // ANDROID | IOS
  final String deviceManufacturer;
  final String deviceModel;
  final String osVersion;
  final String? vendorSignal;

  @override
  List<Object?> get props => [
        platform,
        deviceManufacturer,
        deviceModel,
        osVersion,
        vendorSignal,
      ];
}

class SignedDeviceLoginContext extends Equatable {
  const SignedDeviceLoginContext({
    required this.appInstanceId,
    required this.publicKeyPem,
    required this.platform,
    required this.deviceManufacturer,
    required this.deviceModel,
    required this.osVersion,
    required this.challengeId,
    required this.signature,
    this.vendorSignal,
    this.attestationToken,
  });

  final String appInstanceId;
  final String publicKeyPem;
  final String platform;
  final String deviceManufacturer;
  final String deviceModel;
  final String osVersion;
  final String challengeId;
  final String signature;
  final String? vendorSignal;
  final String? attestationToken;

  Map<String, dynamic> toJson() => {
        'appInstanceId': appInstanceId,
        'publicKey': publicKeyPem,
        'platform': platform,
        'deviceManufacturer': deviceManufacturer,
        'deviceModel': deviceModel,
        'osVersion': osVersion,
        if (vendorSignal != null && vendorSignal!.isNotEmpty) 'vendorSignal': vendorSignal,
        if (attestationToken != null && attestationToken!.isNotEmpty)
          'attestationToken': attestationToken,
        'challengeId': challengeId,
        'signature': signature,
      };

  @override
  List<Object?> get props => [
        appInstanceId,
        publicKeyPem,
        platform,
        deviceModel,
        challengeId,
        signature,
      ];
}

/// Platform channel abstraction over Kotlin (Android) & Swift (iOS) native security hooks.
abstract class NativeDeviceBridge {
  Future<NativeDeviceMetadata> getDeviceMetadata();
  Future<String?> requestAttestationToken({required String challengeNonce});
  Future<void> setScreenCaptureProtection(bool enabled);
}

class MethodChannelDeviceBridge implements NativeDeviceBridge {
  static const MethodChannel _channel = MethodChannel('com.coursatak.app/device_identity');

  @override
  Future<NativeDeviceMetadata> getDeviceMetadata() async {
    try {
      final raw = await _channel.invokeMapMethod<String, dynamic>('getDeviceMetadata');
      if (raw != null) {
        return NativeDeviceMetadata(
          platform: (raw['platform'] as String?) ?? _fallbackPlatform(),
          deviceManufacturer: (raw['deviceManufacturer'] as String?) ?? 'Unknown',
          deviceModel: (raw['deviceModel'] as String?) ?? 'Mobile Device',
          osVersion: (raw['osVersion'] as String?) ?? 'Unknown',
          vendorSignal: raw['vendorSignal'] as String?,
        );
      }
    } catch (_) {
      // Fallback for headless tests / unsupported desktop targets
    }
    return NativeDeviceMetadata(
      platform: _fallbackPlatform(),
      deviceManufacturer: _fallbackPlatform() == 'IOS' ? 'Apple' : 'Android',
      deviceModel: _fallbackPlatform() == 'IOS' ? 'iPhone' : 'Android Emulator',
      osVersion: '14',
    );
  }

  @override
  Future<String?> requestAttestationToken({required String challengeNonce}) async {
    try {
      return await _channel.invokeMethod<String>(
        'requestAttestationToken',
        {'nonce': challengeNonce},
      );
    } catch (_) {
      return null;
    }
  }

  @override
  Future<void> setScreenCaptureProtection(bool enabled) async {
    try {
      await _channel.invokeMethod<bool>('setScreenCaptureProtection', {'enabled': enabled});
    } catch (_) {
      // No-op on platforms without native channel attached
    }
  }

  String _fallbackPlatform() {
    return defaultTargetPlatform == TargetPlatform.iOS ? 'IOS' : 'ANDROID';
  }
}

/// Manages cryptographic installation identity (Ed25519 keypair + installation UUID)
/// stored inside hardware-backed secure storage and formatted to match the NestJS backend
/// SPKI PEM signature verifier verbatim.
class DeviceIdentityService {
  DeviceIdentityService({
    required SecureStorageService secureStorage,
    required NativeDeviceBridge nativeBridge,
    required AppConfig config,
  })  : _secureStorage = secureStorage,
        _nativeBridge = nativeBridge,
        _config = config;

  final SecureStorageService _secureStorage;
  final NativeDeviceBridge _nativeBridge;
  final AppConfig _config;
  final Ed25519 _ed25519 = Ed25519();

  // RFC 8410 ASN.1 DER prefix for Ed25519 SubjectPublicKeyInfo (12 bytes + 32-byte raw pubkey)
  static const List<int> _ed25519SpkiPrefix = [
    0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
  ];

  Future<String> getOrCreateAppInstanceId() async {
    final existing = await _secureStorage.readAppInstanceId();
    if (existing != null && existing.isNotEmpty) {
      return existing;
    }
    final generated = _generateInstallationUuid();
    await _secureStorage.saveAppInstanceId(generated);
    return generated;
  }

  Future<({SimpleKeyPair keyPair, String publicKeyPem})> _getOrCreateKeyPair() async {
    final savedSeed = await _secureStorage.readDevicePrivateSeed();
    final savedPem = await _secureStorage.readDevicePublicPem();

    if (savedSeed != null && savedPem != null && savedSeed.isNotEmpty && savedPem.isNotEmpty) {
      final seedBytes = base64Decode(savedSeed);
      final keyPair = await _ed25519.newKeyPairFromSeed(seedBytes);
      return (keyPair: keyPair, publicKeyPem: savedPem);
    }

    final keyPair = await _ed25519.newKeyPair();
    final seedBytes = await keyPair.extractPrivateKeyBytes();
    final publicKey = await keyPair.extractPublicKey();
    final pem = encodeEd25519PublicKeyToSpkiPem(publicKey.bytes);

    await _secureStorage.saveDevicePrivateSeed(base64Encode(seedBytes));
    await _secureStorage.saveDevicePublicPem(pem);

    return (keyPair: keyPair, publicKeyPem: pem);
  }

  /// Builds the signed device proof matching backend canonical payload:
  /// `${challengeId}:${nonce}:${appInstanceId}:${normalizedIdentifier}`.
  Future<SignedDeviceLoginContext> buildSignedLoginContext({
    required String challengeId,
    required String nonce,
    required String normalizedIdentifier,
  }) async {
    final appInstanceId = await getOrCreateAppInstanceId();
    final keys = await _getOrCreateKeyPair();
    final metadata = await _nativeBridge.getDeviceMetadata();

    final canonicalPayload = '$challengeId:$nonce:$appInstanceId:$normalizedIdentifier';
    final sig = await _ed25519.sign(
      utf8.encode(canonicalPayload),
      keyPair: keys.keyPair,
    );

    final nativeAttestation = await _nativeBridge.requestAttestationToken(
      challengeNonce: nonce,
    );

    final attestationToken = nativeAttestation ??
        (kReleaseMode ? null : (_config.devAttestationToken ?? 'mock_strong_play_integrity'));

    return SignedDeviceLoginContext(
      appInstanceId: appInstanceId,
      publicKeyPem: keys.publicKeyPem,
      platform: metadata.platform,
      deviceManufacturer: metadata.deviceManufacturer,
      deviceModel: metadata.deviceModel,
      osVersion: metadata.osVersion,
      vendorSignal: metadata.vendorSignal,
      attestationToken: attestationToken,
      challengeId: challengeId,
      signature: base64Encode(sig.bytes),
    );
  }

  static String encodeEd25519PublicKeyToSpkiPem(List<int> rawPublicKeyBytes) {
    final der = <int>[..._ed25519SpkiPrefix, ...rawPublicKeyBytes];
    final b64 = base64Encode(der);
    final lines = <String>[];
    for (var i = 0; i < b64.length; i += 64) {
      final end = (i + 64 < b64.length) ? i + 64 : b64.length;
      lines.add(b64.substring(i, end));
    }
    return '-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----';
  }

  static String _generateInstallationUuid() {
    final rng = Random.secure();
    final bytes = List<int>.generate(16, (_) => rng.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-${hex.substring(12, 16)}-${hex.substring(16, 20)}-${hex.substring(20)}';
  }
}
