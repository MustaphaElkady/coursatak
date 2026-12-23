import 'package:equatable/equatable.dart';

class SignedWatermarkModel extends Equatable {
  const SignedWatermarkModel({
    required this.displayName,
    required this.maskedPhone,
    required this.studentCode,
    required this.sessionTag,
    required this.issuedAt,
    required this.expiresAt,
    required this.signature,
  });

  final String displayName;
  final String maskedPhone;
  final String studentCode;
  final String sessionTag;
  final DateTime issuedAt;
  final DateTime expiresAt;
  final String signature;

  bool get isExpired => DateTime.now().isAfter(expiresAt);

  bool get hasValidFields =>
      displayName.trim().isNotEmpty &&
      studentCode.trim().isNotEmpty &&
      sessionTag.trim().isNotEmpty &&
      signature.trim().isNotEmpty;

  factory SignedWatermarkModel.fromJson(Map<String, dynamic> json) => SignedWatermarkModel(
        displayName: (json['displayName'] as String?) ?? '',
        maskedPhone: (json['maskedPhone'] as String?) ?? '',
        studentCode: (json['studentCode'] as String?) ?? '',
        sessionTag: (json['sessionTag'] as String?) ?? '',
        issuedAt: _parseIso(json['issuedAt']) ?? DateTime.fromMillisecondsSinceEpoch(0),
        expiresAt: _parseIso(json['expiresAt']) ?? DateTime.fromMillisecondsSinceEpoch(0),
        signature: (json['signature'] as String?) ?? '',
      );

  Map<String, dynamic> toJson() => {
        'displayName': displayName,
        'maskedPhone': maskedPhone,
        'studentCode': studentCode,
        'sessionTag': sessionTag,
        'issuedAt': issuedAt.toUtc().toIso8601String(),
        'expiresAt': expiresAt.toUtc().toIso8601String(),
        'signature': signature,
      };

  @override
  List<Object?> get props => [
        displayName,
        maskedPhone,
        studentCode,
        sessionTag,
        issuedAt,
        expiresAt,
        signature,
      ];
}

class OnlinePlaybackAuthModel extends Equatable {
  const OnlinePlaybackAuthModel({
    required this.sessionId,
    required this.lessonId,
    required this.mediaId,
    required this.provider,
    required this.otp,
    required this.playbackInfo,
    required this.expiresAt,
    required this.watermark,
  });

  final String sessionId;
  final String lessonId;
  final String mediaId;
  final String provider; // VDOCIPHER | PLACEHOLDER
  final String otp;
  final String playbackInfo;
  final DateTime expiresAt;
  final SignedWatermarkModel watermark;

  bool get isVdoCipher => provider.toUpperCase() == 'VDOCIPHER';

  factory OnlinePlaybackAuthModel.fromJson(Map<String, dynamic> json) {
    final payload = (json['providerPayload'] as Map<String, dynamic>?) ?? const {};
    return OnlinePlaybackAuthModel(
      sessionId: (json['sessionId'] as String?) ?? '',
      lessonId: (json['lessonId'] as String?) ?? '',
      mediaId: (json['mediaId'] as String?) ?? (payload['mediaId'] as String?) ?? '',
      provider: (json['provider'] as String?) ?? 'PLACEHOLDER',
      otp: (payload['otp'] as String?) ?? '',
      playbackInfo: (payload['playbackInfo'] as String?) ?? '',
      expiresAt: _parseIso(json['expiresAt']) ?? DateTime.now(),
      watermark: SignedWatermarkModel.fromJson(
        (json['watermark'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }

  @override
  List<Object?> get props => [sessionId, lessonId, mediaId, provider, otp, playbackInfo, expiresAt];
}

class OfflineLicenseAuthModel extends Equatable {
  const OfflineLicenseAuthModel({
    required this.licenseId,
    required this.lessonId,
    required this.mediaId,
    required this.status,
    required this.provider,
    required this.otp,
    required this.playbackInfo,
    required this.expiresAt,
    required this.watermark,
    this.downloadRecordId,
  });

  final String licenseId;
  final String? downloadRecordId;
  final String lessonId;
  final String mediaId;
  final String status;
  final String provider;
  final String otp;
  final String playbackInfo;
  final DateTime expiresAt;
  final SignedWatermarkModel watermark;

  bool get isVdoCipher => provider.toUpperCase() == 'VDOCIPHER';

  factory OfflineLicenseAuthModel.fromJson(Map<String, dynamic> json) {
    final payload = (json['providerPayload'] as Map<String, dynamic>?) ?? const {};
    return OfflineLicenseAuthModel(
      licenseId: (json['licenseId'] as String?) ?? '',
      downloadRecordId: json['downloadRecordId'] as String?,
      lessonId: (json['lessonId'] as String?) ?? '',
      mediaId: (json['mediaId'] as String?) ?? (payload['mediaId'] as String?) ?? '',
      status: (json['status'] as String?) ?? 'ISSUED',
      provider: (json['provider'] as String?) ?? 'PLACEHOLDER',
      otp: (payload['otp'] as String?) ?? (payload['offlineOtp'] as String?) ?? '',
      playbackInfo: (payload['playbackInfo'] as String?) ?? '',
      expiresAt: _parseIso(json['expiresAt']) ?? DateTime.now(),
      watermark: SignedWatermarkModel.fromJson(
        (json['watermark'] as Map<String, dynamic>?) ?? const {},
      ),
    );
  }

  @override
  List<Object?> get props => [licenseId, lessonId, mediaId, status, provider, expiresAt];
}

enum LocalDownloadState {
  queued,
  downloading,
  paused,
  completed,
  failed,
  revoked,
  expired,
}

/// Securely persisted offline DRM entitlement bound to a single student & installation.
/// Stored ONLY in hardware-backed flutter_secure_storage (never plaintext SharedPreferences).
class OfflineEntitlementRecord extends Equatable {
  const OfflineEntitlementRecord({
    required this.licenseId,
    required this.lessonId,
    required this.lessonTitleAr,
    required this.courseId,
    required this.mediaId,
    required this.provider,
    required this.studentId,
    required this.appInstanceId,
    required this.status,
    required this.localState,
    required this.downloadPercent,
    required this.expiresAt,
    required this.watermark,
    this.lastSyncedAt,
    this.errorMessage,
  });

  final String licenseId;
  final String lessonId;
  final String lessonTitleAr;
  final String courseId;
  final String mediaId;
  final String provider;
  final String studentId;
  final String appInstanceId;
  final String status; // ISSUED | ACTIVE | EXPIRED | REVOCATION_PENDING | REVOKED
  final LocalDownloadState localState;
  final int downloadPercent;
  final DateTime expiresAt;
  final SignedWatermarkModel watermark;
  final DateTime? lastSyncedAt;
  final String? errorMessage;

  bool get isVdoCipher => provider.toUpperCase() == 'VDOCIPHER';

  bool get isExpired =>
      DateTime.now().isAfter(expiresAt) || watermark.isExpired || status == 'EXPIRED';

  bool get isRevoked =>
      status == 'REVOKED' ||
      status == 'REVOCATION_PENDING' ||
      localState == LocalDownloadState.revoked;

  bool get isPlayableOffline =>
      localState == LocalDownloadState.completed &&
      !isExpired &&
      !isRevoked &&
      watermark.hasValidFields;

  OfflineEntitlementRecord copyWith({
    String? status,
    LocalDownloadState? localState,
    int? downloadPercent,
    DateTime? expiresAt,
    SignedWatermarkModel? watermark,
    DateTime? lastSyncedAt,
    String? errorMessage,
  }) =>
      OfflineEntitlementRecord(
        licenseId: licenseId,
        lessonId: lessonId,
        lessonTitleAr: lessonTitleAr,
        courseId: courseId,
        mediaId: mediaId,
        provider: provider,
        studentId: studentId,
        appInstanceId: appInstanceId,
        status: status ?? this.status,
        localState: localState ?? this.localState,
        downloadPercent: downloadPercent ?? this.downloadPercent,
        expiresAt: expiresAt ?? this.expiresAt,
        watermark: watermark ?? this.watermark,
        lastSyncedAt: lastSyncedAt ?? this.lastSyncedAt,
        errorMessage: errorMessage,
      );

  factory OfflineEntitlementRecord.fromJson(Map<String, dynamic> json) => OfflineEntitlementRecord(
        licenseId: (json['licenseId'] as String?) ?? '',
        lessonId: (json['lessonId'] as String?) ?? '',
        lessonTitleAr: (json['lessonTitleAr'] as String?) ?? '',
        courseId: (json['courseId'] as String?) ?? '',
        mediaId: (json['mediaId'] as String?) ?? '',
        provider: (json['provider'] as String?) ?? 'VDOCIPHER',
        studentId: (json['studentId'] as String?) ?? '',
        appInstanceId: (json['appInstanceId'] as String?) ?? '',
        status: (json['status'] as String?) ?? (json['serverStatus'] as String?) ?? 'ISSUED',
        localState: LocalDownloadState.values.firstWhere(
          (e) => e.name == json['localState'],
          orElse: () => LocalDownloadState.queued,
        ),
        downloadPercent: (json['downloadPercent'] as int?) ?? 0,
        expiresAt: _parseIso(json['expiresAt']) ?? DateTime.fromMillisecondsSinceEpoch(0),
        watermark: SignedWatermarkModel.fromJson(
          (json['watermark'] as Map<String, dynamic>?) ?? const {},
        ),
        lastSyncedAt: _parseIso(json['lastSyncedAt']),
        errorMessage: json['errorMessage'] as String?,
      );

  Map<String, dynamic> toJson() => {
        'licenseId': licenseId,
        'lessonId': lessonId,
        'lessonTitleAr': lessonTitleAr,
        'courseId': courseId,
        'mediaId': mediaId,
        'provider': provider,
        'studentId': studentId,
        'appInstanceId': appInstanceId,
        'status': status,
        'localState': localState.name,
        'downloadPercent': downloadPercent,
        'expiresAt': expiresAt.toUtc().toIso8601String(),
        'watermark': watermark.toJson(),
        if (lastSyncedAt != null) 'lastSyncedAt': lastSyncedAt!.toUtc().toIso8601String(),
        if (errorMessage != null) 'errorMessage': errorMessage,
      };

  @override
  List<Object?> get props => [
        licenseId,
        lessonId,
        mediaId,
        studentId,
        appInstanceId,
        status,
        localState,
        downloadPercent,
        expiresAt,
      ];
}

class HeartbeatResult extends Equatable {
  const HeartbeatResult({required this.status, this.reason});

  final String status; // CONTINUE | TERMINATE
  final String? reason;

  bool get shouldTerminate => status == 'TERMINATE';

  factory HeartbeatResult.fromJson(Map<String, dynamic> json) => HeartbeatResult(
        status: (json['status'] as String?) ?? 'CONTINUE',
        reason: json['reason'] as String?,
      );

  @override
  List<Object?> get props => [status, reason];
}

class OfflineSyncItemResult extends Equatable {
  const OfflineSyncItemResult({
    required this.licenseId,
    required this.lessonId,
    required this.mediaId,
    required this.status,
    required this.mustDeleteLocalMedia,
    required this.expiresAt,
  });

  final String licenseId;
  final String lessonId;
  final String mediaId;
  final String status;
  final bool mustDeleteLocalMedia;
  final DateTime expiresAt;

  factory OfflineSyncItemResult.fromJson(Map<String, dynamic> json) => OfflineSyncItemResult(
        licenseId: (json['licenseId'] as String?) ?? '',
        lessonId: (json['lessonId'] as String?) ?? '',
        mediaId: (json['mediaId'] as String?) ?? '',
        status: (json['status'] as String?) ?? 'ACTIVE',
        mustDeleteLocalMedia: (json['mustDeleteLocalMedia'] as bool?) ?? false,
        expiresAt: _parseIso(json['expiresAt']) ?? DateTime.fromMillisecondsSinceEpoch(0),
      );

  @override
  List<Object?> get props => [licenseId, lessonId, mediaId, status, mustDeleteLocalMedia];
}

DateTime? _parseIso(dynamic raw) {
  if (raw is String && raw.isNotEmpty) {
    return DateTime.tryParse(raw);
  }
  return null;
}
