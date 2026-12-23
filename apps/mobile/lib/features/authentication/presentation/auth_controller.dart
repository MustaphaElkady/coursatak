import 'dart:async';

import 'package:equatable/equatable.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/networking/api_exception.dart';
import '../../../core/storage/local_prefs_service.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/core_providers.dart';
import '../../offline_downloads/presentation/offline_download_controller.dart';
import '../data/auth_repository.dart';

enum AuthStatus {
  initializing,
  onboarding,
  unauthenticated,
  pendingApproval,
  securityBlocked,
  authenticated,
}

class AuthState extends Equatable {
  const AuthState({
    required this.status,
    this.user,
    this.pendingIdentifier,
    this.securityError,
    this.isBusy = false,
  });

  final AuthStatus status;
  final StudentUserModel? user;
  final String? pendingIdentifier;
  final ApiException? securityError;
  final bool isBusy;

  const AuthState.initializing() : this(status: AuthStatus.initializing);

  AuthState copyWith({
    AuthStatus? status,
    StudentUserModel? user,
    String? pendingIdentifier,
    ApiException? securityError,
    bool? isBusy,
    bool clearSecurityError = false,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: user ?? this.user,
      pendingIdentifier: pendingIdentifier ?? this.pendingIdentifier,
      securityError: clearSecurityError ? null : (securityError ?? this.securityError),
      isBusy: isBusy ?? this.isBusy,
    );
  }

  @override
  List<Object?> get props => [status, user, pendingIdentifier, securityError, isBusy];
}

class AuthController extends StateNotifier<AuthState> {
  AuthController({
    required AuthRepository repository,
    required LocalPrefsService localPrefs,
    Future<void> Function(String studentId)? onAuthenticatedSync,
    Future<void> Function()? onPurgeOfflineMedia,
  })  : _repo = repository,
        _prefs = localPrefs,
        _onAuthenticatedSync = onAuthenticatedSync,
        _onPurgeOfflineMedia = onPurgeOfflineMedia,
        super(const AuthState.initializing());

  final AuthRepository _repo;
  final LocalPrefsService _prefs;
  final Future<void> Function(String studentId)? _onAuthenticatedSync;
  final Future<void> Function()? _onPurgeOfflineMedia;

  Future<void> bootstrap() async {
    if (!_prefs.hasSeenOnboarding) {
      state = const AuthState(status: AuthStatus.onboarding);
      return;
    }

    final hasTokens = await _repo.hasStoredTokens();
    if (!hasTokens) {
      state = const AuthState(status: AuthStatus.unauthenticated);
      return;
    }

    try {
      final me = await _repo.fetchMe();
      _applyUserStatus(me);
    } on ApiException catch (e) {
      _handleAuthException(e);
    } catch (_) {
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  Future<void> completeOnboarding() async {
    await _prefs.markOnboardingSeen();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  Future<void> login({
    required String identifier,
    required String password,
  }) async {
    state = state.copyWith(isBusy: true, clearSecurityError: true);
    try {
      final result = await _repo.loginStudent(
        identifier: identifier,
        password: password,
      );
      _applyUserStatus(result.user);
    } on ApiException catch (e) {
      state = state.copyWith(isBusy: false);
      if (e.isAccountPending) {
        state = AuthState(
          status: AuthStatus.pendingApproval,
          pendingIdentifier: identifier.trim(),
          securityError: e,
        );
        return;
      }
      if (e.isAccountBlocked || e.isDeviceSecurityBlock) {
        state = AuthState(
          status: AuthStatus.securityBlocked,
          securityError: e,
        );
        return;
      }
      rethrow;
    }
  }

  Future<void> register({
    required String fullName,
    required String phone,
    String? email,
    required String password,
    required String university,
    String? faculty,
    required String academicYear,
  }) async {
    state = state.copyWith(isBusy: true, clearSecurityError: true);
    try {
      final createdUser = await _repo.registerStudent(
        fullName: fullName,
        phone: phone,
        email: email,
        password: password,
        university: university,
        faculty: faculty,
        academicYear: academicYear,
      );
      // Newly registered students ALWAYS enter PENDING status until admin approval
      state = AuthState(
        status: AuthStatus.pendingApproval,
        user: createdUser,
        pendingIdentifier: createdUser.phone,
      );
    } finally {
      if (state.isBusy) {
        state = state.copyWith(isBusy: false);
      }
    }
  }

  Future<void> refreshSessionUser() async {
    try {
      final me = await _repo.fetchMe();
      _applyUserStatus(me);
    } on ApiException catch (e) {
      _handleAuthException(e);
    }
  }

  void handleSecurityBlock(ApiException error) {
    if (error.isAccountPending) {
      state = AuthState(
        status: AuthStatus.pendingApproval,
        securityError: error,
      );
    } else if (error.isAccountBlocked ||
        error.isDeviceSecurityBlock ||
        error.code == ApiErrorCodes.authRefreshReuse) {
      unawaited(_onPurgeOfflineMedia?.call().catchError((Object _) {}));
      state = AuthState(
        status: AuthStatus.securityBlocked,
        securityError: error,
      );
    } else {
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  void returnToLogin() {
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  Future<void> logout() async {
    await _repo.logout();
    await _onPurgeOfflineMedia?.call().catchError((Object _) {});
    state = const AuthState(status: AuthStatus.unauthenticated);
  }

  void _applyUserStatus(StudentUserModel user) {
    if (user.status == 'PENDING') {
      state = AuthState(
        status: AuthStatus.pendingApproval,
        user: user,
        pendingIdentifier: user.phone,
      );
      return;
    }
    if (user.status != 'ACTIVE') {
      final code = switch (user.status) {
        'BANNED' => ApiErrorCodes.authAccountBanned,
        'SUSPENDED' => ApiErrorCodes.authAccountSuspended,
        'REJECTED' => ApiErrorCodes.authAccountRejected,
        _ => ApiErrorCodes.authAccountSuspended,
      };
      state = AuthState(
        status: AuthStatus.securityBlocked,
        user: user,
        securityError: ApiException(
          code: code,
          message: 'Your account status is ${user.status}.',
          messageAr: 'لا يمكن الوصول حالياً لأن حالة حسابك هي: ${user.status}.',
        ),
      );
      return;
    }

    state = AuthState(
      status: AuthStatus.authenticated,
      user: user,
    );
    unawaited(_onAuthenticatedSync?.call(user.id).catchError((Object _) {}));
  }

  void _handleAuthException(ApiException e) {
    if (e.isAccountPending) {
      state = AuthState(status: AuthStatus.pendingApproval, securityError: e);
    } else if (e.isAccountBlocked || e.isDeviceSecurityBlock) {
      state = AuthState(status: AuthStatus.securityBlocked, securityError: e);
    } else {
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }
}

final authControllerProvider = StateNotifierProvider<AuthController, AuthState>((ref) {
  final controller = AuthController(
    repository: ref.watch(authRepositoryProvider),
    localPrefs: ref.watch(localPrefsProvider),
    onAuthenticatedSync: (studentId) => ref
        .read(offlineDownloadControllerProvider.notifier)
        .syncOnReconnect(currentStudentId: studentId),
    onPurgeOfflineMedia: () =>
        ref.read(offlineDownloadControllerProvider.notifier).purgeAllLocalDownloads(),
  );
  ref.watch(apiClientProvider).onSecurityEvent = controller.handleSecurityBlock;
  return controller;
});
