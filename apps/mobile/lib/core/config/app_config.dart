import 'package:flutter/foundation.dart';

/// Environment configuration injected via `--dart-define`.
/// Never stores permanent DRM provider secrets or privileged backend credentials.
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    required this.devAttestationToken,
  });

  final String apiBaseUrl;
  final String? devAttestationToken;

  factory AppConfig.fromEnvironment() {
    const definedBase = String.fromEnvironment('API_BASE_URL');
    const definedMockToken = String.fromEnvironment('DEV_ATTESTATION_TOKEN');

    final defaultBase = !kIsWeb && defaultTargetPlatform == TargetPlatform.android
        ? 'http://10.0.2.2:3000/api/v1'
        : 'http://localhost:3000/api/v1';

    return AppConfig(
      apiBaseUrl: definedBase.isNotEmpty ? definedBase : defaultBase,
      devAttestationToken: definedMockToken.isNotEmpty ? definedMockToken : null,
    );
  }
}
