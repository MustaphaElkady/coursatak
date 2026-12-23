import 'dart:async';

import 'package:dio/dio.dart';

import '../config/app_config.dart';
import '../security/device_identity_service.dart';
import '../storage/secure_storage_service.dart';
import 'api_exception.dart';

typedef SecurityFailureCallback = void Function(ApiException exception);

/// Centralized Dio HTTP client with:
/// - Automatic `Authorization: Bearer <jwt>` and `X-App-Instance-Id` headers
/// - Single-flight refresh token rotation on 401 expiry
/// - Centralized parsing of Phase 1 `{ success, data, meta }` and `{ success: false, error }` envelopes
/// - Immediate propagation of account revocation / device security blocks
class ApiClient {
  ApiClient({
    required AppConfig config,
    required SecureStorageService secureStorage,
    required DeviceIdentityService deviceIdentity,
    Dio? dio,
    Dio? refreshDio,
    this.onSecurityEvent,
  })  : _secureStorage = secureStorage,
        _deviceIdentity = deviceIdentity,
        _refreshDio = refreshDio,
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: config.apiBaseUrl,
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 20),
                headers: const {
                  'Content-Type': 'application/json',
                  'Accept': 'application/json',
                  'Accept-Language': 'ar',
                },
              ),
            ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: _onRequest,
        onError: _onError,
      ),
    );
  }

  final Dio _dio;
  final Dio? _refreshDio;
  final SecureStorageService _secureStorage;
  final DeviceIdentityService _deviceIdentity;
  SecurityFailureCallback? onSecurityEvent;

  Completer<bool>? _refreshCompleter;

  Dio get rawDio => _dio;

  Future<void> _onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final token = await _secureStorage.readAccessToken();
    if (token != null && token.isNotEmpty) {
      options.headers['Authorization'] = 'Bearer $token';
    }
    final instanceId = await _deviceIdentity.getOrCreateAppInstanceId();
    options.headers['x-app-instance-id'] = instanceId;
    handler.next(options);
  }

  Future<void> _onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final apiErr = ApiException.fromDioError(err);
    final reqOptions = err.requestOptions;

    final isAuthEndpoint = reqOptions.path.contains('/auth/login') ||
        reqOptions.path.contains('/auth/refresh') ||
        reqOptions.path.contains('/auth/students/register');

    // Attempt single-flight refresh token rotation on 401
    if (err.response?.statusCode == 401 &&
        !isAuthEndpoint &&
        reqOptions.extra['_retried'] != true) {
      final refreshed = await _tryRefreshSession();
      if (refreshed) {
        reqOptions.extra['_retried'] = true;
        final newToken = await _secureStorage.readAccessToken();
        if (newToken != null) {
          reqOptions.headers['Authorization'] = 'Bearer $newToken';
        }
        try {
          final response = await _dio.fetch<dynamic>(reqOptions);
          handler.resolve(response);
          return;
        } on DioException catch (retryErr) {
          handler.reject(retryErr);
          return;
        }
      }
    }

    if (apiErr.isAccountBlocked ||
        apiErr.isDeviceSecurityBlock ||
        apiErr.code == ApiErrorCodes.authRefreshReuse) {
      onSecurityEvent?.call(apiErr);
    }

    handler.next(err);
  }

  Future<bool> _tryRefreshSession() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    _refreshCompleter = Completer<bool>();
    try {
      final refreshToken = await _secureStorage.readRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) {
        _refreshCompleter!.complete(false);
        return false;
      }

      final refreshDio = _refreshDio ??
          Dio(
            BaseOptions(
              baseUrl: _dio.options.baseUrl,
              headers: const {'Content-Type': 'application/json'},
            ),
          );
      final res = await refreshDio.post<Map<String, dynamic>>(
        '/auth/refresh',
        data: {'refreshToken': refreshToken},
      );

      final data = res.data?['data'] as Map<String, dynamic>?;
      final nextAccess = data?['accessToken'] as String?;
      final nextRefresh = data?['refreshToken'] as String?;
      if (nextAccess != null && nextRefresh != null) {
        await _secureStorage.saveTokens(
          accessToken: nextAccess,
          refreshToken: nextRefresh,
        );
        _refreshCompleter!.complete(true);
        return true;
      }

      await _secureStorage.clearTokens();
      _refreshCompleter!.complete(false);
      return false;
    } on DioException catch (e) {
      final parsed = ApiException.fromDioError(e);
      await _secureStorage.clearTokens();
      onSecurityEvent?.call(parsed);
      _refreshCompleter!.complete(false);
      return false;
    } finally {
      _refreshCompleter = null;
    }
  }

  Future<T> get<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    required T Function(dynamic json) parser,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        path,
        queryParameters: queryParameters,
      );
      return parser(_unwrapData(res.data));
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<({T data, Map<String, dynamic> meta})> getWithMeta<T>(
    String path, {
    Map<String, dynamic>? queryParameters,
    required T Function(dynamic json) parser,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        path,
        queryParameters: queryParameters,
      );
      final body = res.data ?? const <String, dynamic>{};
      return (
        data: parser(_unwrapData(body)),
        meta: (body['meta'] as Map<String, dynamic>?) ?? const <String, dynamic>{},
      );
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<T> post<T>(
    String path, {
    Object? data,
    required T Function(dynamic json) parser,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(path, data: data);
      return parser(_unwrapData(res.data));
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<T> patch<T>(
    String path, {
    Object? data,
    required T Function(dynamic json) parser,
  }) async {
    try {
      final res = await _dio.patch<Map<String, dynamic>>(path, data: data);
      return parser(_unwrapData(res.data));
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  Future<T> put<T>(
    String path, {
    Object? data,
    required T Function(dynamic json) parser,
  }) async {
    try {
      final res = await _dio.put<Map<String, dynamic>>(path, data: data);
      return parser(_unwrapData(res.data));
    } on DioException catch (e) {
      throw ApiException.fromDioError(e);
    }
  }

  dynamic _unwrapData(Map<String, dynamic>? body) {
    if (body == null || body['success'] == false) {
      throw const ApiException(
        code: ApiErrorCodes.unknownError,
        message: 'Malformed API response',
        messageAr: 'استجابة غير صالحة من الخادم.',
      );
    }
    return body['data'];
  }
}
