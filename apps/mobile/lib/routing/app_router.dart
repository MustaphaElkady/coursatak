import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/localization/app_strings.dart';
import '../features/approval_status/presentation/pending_approval_screen.dart';
import '../features/authentication/presentation/auth_controller.dart';
import '../features/authentication/presentation/login_screen.dart';
import '../features/authentication/presentation/password_reset_screen.dart';
import '../features/catalog/presentation/course_catalog_screen.dart';
import '../features/courses/presentation/course_details_screen.dart';
import '../features/home/presentation/home_screen.dart';
import '../features/instructors/presentation/instructors_screen.dart';
import '../features/lessons/presentation/lesson_detail_screen.dart';
import '../features/notifications/presentation/notifications_screen.dart';
import '../features/offline_downloads/presentation/offline_downloads_screen.dart';
import '../features/onboarding/presentation/onboarding_screen.dart';
import '../features/pdf_reader/presentation/pdf_materials_screen.dart';
import '../features/profile/presentation/profile_screen.dart';
import '../features/registration/presentation/register_screen.dart';
import '../features/security_status/presentation/security_status_screen.dart';
import '../features/settings/presentation/settings_screen.dart';
import '../features/splash/presentation/splash_screen.dart';
import '../features/subjects/presentation/subjects_screen.dart';
import '../features/video_player/presentation/protected_video_player_screen.dart';

class _AuthRouterRefresh extends ChangeNotifier {
  _AuthRouterRefresh(Ref ref) {
    _sub = ref.listen<AuthState>(
      authControllerProvider,
      (_, __) => notifyListeners(),
    );
  }

  late final ProviderSubscription<AuthState> _sub;

  @override
  void dispose() {
    _sub.close();
    super.dispose();
  }
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final refreshListenable = _AuthRouterRefresh(ref);
  ref.onDispose(refreshListenable.dispose);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refreshListenable,
    redirect: (context, state) {
      final auth = ref.read(authControllerProvider);
      final loc = state.matchedLocation;

      switch (auth.status) {
        case AuthStatus.initializing:
          return loc == '/splash' ? null : '/splash';
        case AuthStatus.onboarding:
          return loc == '/onboarding' ? null : '/onboarding';
        case AuthStatus.unauthenticated:
          const allowed = {'/login', '/register', '/password-reset'};
          return allowed.contains(loc) ? null : '/login';
        case AuthStatus.pendingApproval:
          return loc == '/pending-approval' ? null : '/pending-approval';
        case AuthStatus.securityBlocked:
          return loc == '/security-status' ? null : '/security-status';
        case AuthStatus.authenticated:
          const authOnly = {
            '/splash',
            '/onboarding',
            '/login',
            '/register',
            '/password-reset',
            '/pending-approval',
            '/security-status',
          };
          return authOnly.contains(loc) ? '/home' : null;
      }
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, __) => const SplashScreen()),
      GoRoute(path: '/onboarding', builder: (_, __) => const OnboardingScreen()),
      GoRoute(path: '/login', builder: (_, __) => const LoginScreen()),
      GoRoute(path: '/register', builder: (_, __) => const RegisterScreen()),
      GoRoute(path: '/password-reset', builder: (_, __) => const PasswordResetScreen()),
      GoRoute(path: '/pending-approval', builder: (_, __) => const PendingApprovalScreen()),
      GoRoute(path: '/security-status', builder: (_, __) => const SecurityStatusScreen()),

      // Authenticated Student Bottom Navigation Shell
      StatefulShellRoute.indexedStack(
        builder: (context, state, navigationShell) =>
            _StudentNavigationShell(navigationShell: navigationShell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(path: '/home', builder: (_, __) => const HomeScreen()),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/catalog',
                builder: (_, state) => CourseCatalogScreen(
                  initialSubjectId: state.uri.queryParameters['subjectId'],
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(path: '/downloads', builder: (_, __) => const OfflineDownloadsScreen()),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(path: '/profile', builder: (_, __) => const ProfileScreen()),
            ],
          ),
        ],
      ),

      // Authenticated Detail Routes
      GoRoute(path: '/subjects', builder: (_, __) => const SubjectsScreen()),
      GoRoute(path: '/instructors', builder: (_, __) => const InstructorsScreen()),
      GoRoute(
        path: '/instructors/:id',
        builder: (_, state) => InstructorDetailScreen(
          instructorId: state.pathParameters['id']!,
        ),
      ),
      GoRoute(
        path: '/courses/:id',
        builder: (_, state) => CourseDetailsScreen(
          courseId: state.pathParameters['id']!,
        ),
      ),
      GoRoute(
        path: '/courses/:id/materials',
        builder: (_, state) => PdfMaterialsScreen(
          courseId: state.pathParameters['id']!,
        ),
      ),
      GoRoute(
        path: '/lessons/:id',
        builder: (_, state) => LessonDetailScreen(
          lessonId: state.pathParameters['id']!,
        ),
      ),
      GoRoute(
        path: '/video/:lessonId',
        builder: (_, state) => ProtectedVideoPlayerScreen(
          lessonId: state.pathParameters['lessonId']!,
          isOfflineMode: state.uri.queryParameters['mode'] == 'offline',
        ),
      ),
      GoRoute(path: '/notifications', builder: (_, __) => const NotificationsScreen()),
      GoRoute(path: '/settings', builder: (_, __) => const SettingsScreen()),
    ],
  );
});

class _StudentNavigationShell extends StatelessWidget {
  const _StudentNavigationShell({required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    return Scaffold(
      body: navigationShell,
      bottomNavigationBar: NavigationBar(
        selectedIndex: navigationShell.currentIndex,
        onDestinationSelected: (index) => navigationShell.goBranch(
          index,
          initialLocation: index == navigationShell.currentIndex,
        ),
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home_rounded),
            label: s.navHome,
          ),
          NavigationDestination(
            icon: const Icon(Icons.menu_book_outlined),
            selectedIcon: const Icon(Icons.menu_book_rounded),
            label: s.navCatalog,
          ),
          NavigationDestination(
            icon: const Icon(Icons.download_for_offline_outlined),
            selectedIcon: const Icon(Icons.download_for_offline_rounded),
            label: s.navDownloads,
          ),
          NavigationDestination(
            icon: const Icon(Icons.person_outline_rounded),
            selectedIcon: const Icon(Icons.person_rounded),
            label: s.navProfile,
          ),
        ],
      ),
    );
  }
}
