import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';

final notificationsListProvider =
    FutureProvider.autoDispose<({List<NotificationModel> items, int unreadCount})>(
  (ref) => ref.watch(learningRepositoryProvider).fetchNotifications(),
);

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final async = ref.watch(notificationsListProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(s.notificationsTitle),
        actions: [
          TextButton(
            onPressed: () async {
              await ref.read(learningRepositoryProvider).markAllNotificationsRead();
              ref.invalidate(notificationsListProvider);
              ref.invalidate(homeOverviewProvider);
            },
            child: Text(s.markAllRead),
          ),
        ],
      ),
      body: async.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (err, _) => AsyncErrorView(
          message: err is ApiException
              ? err.localizedMessage(isArabic: s.isArabic)
              : s.emptyState,
          onRetry: () => ref.invalidate(notificationsListProvider),
        ),
        data: (data) {
          if (data.items.isEmpty) {
            return EmptyPlaceholderView(
              icon: Icons.notifications_none_rounded,
              title: s.emptyState,
            );
          }

          return ListView.separated(
            padding: const EdgeInsets.all(16),
            itemCount: data.items.length,
            separatorBuilder: (_, __) => const SizedBox(height: 10),
            itemBuilder: (context, idx) {
              final item = data.items[idx];
              return Card(
                color: item.isUnread
                    ? AppTheme.brandPrimary.withValues(alpha: 0.06)
                    : null,
                child: ListTile(
                  leading: Icon(
                    item.isUnread
                        ? Icons.mark_email_unread_outlined
                        : Icons.notifications_outlined,
                    color: item.isUnread ? AppTheme.brandPrimary : Colors.grey,
                  ),
                  title: Text(
                    s.isArabic ? item.titleAr : (item.titleEn ?? item.titleAr),
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text(
                    s.isArabic ? item.bodyAr : (item.bodyEn ?? item.bodyAr),
                  ),
                  onTap: item.isUnread
                      ? () async {
                          await ref.read(learningRepositoryProvider).markNotificationRead(item.id);
                          ref.invalidate(notificationsListProvider);
                          ref.invalidate(homeOverviewProvider);
                        }
                      : null,
                ),
              );
            },
          );
        },
      ),
    );
  }
}
