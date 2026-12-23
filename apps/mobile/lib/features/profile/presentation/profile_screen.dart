import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../../core/theme/app_theme.dart';
import '../../../shared/models/domain_models.dart';
import '../../../shared/services/learning_repository.dart';
import '../../../shared/widgets/common_widgets.dart';
import '../../authentication/presentation/auth_controller.dart';

final myDevicesProvider = FutureProvider.autoDispose<List<DeviceBindingSummary>>(
  (ref) => ref.watch(learningRepositoryProvider).fetchMyDevices(),
);

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  Future<void> _showEditDialog(
    BuildContext context,
    WidgetRef ref,
    StudentUserModel user,
  ) async {
    final s = AppStrings.of(context);
    final nameCtrl = TextEditingController(text: user.fullName);
    final uniCtrl = TextEditingController(text: user.studentProfile?.university ?? '');
    final yearCtrl = TextEditingController(text: user.studentProfile?.academicYear ?? '');

    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(s.isArabic ? 'تعديل البيانات الشخصية' : 'Edit Profile'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(controller: nameCtrl, decoration: InputDecoration(labelText: s.fullName)),
            const SizedBox(height: 10),
            TextField(controller: uniCtrl, decoration: InputDecoration(labelText: s.university)),
            const SizedBox(height: 10),
            TextField(controller: yearCtrl, decoration: InputDecoration(labelText: s.academicYear)),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(), child: Text(s.skip)),
          FilledButton(
            onPressed: () async {
              try {
                await ref.read(learningRepositoryProvider).updateOwnProfile(
                      fullName: nameCtrl.text,
                      university: uniCtrl.text,
                      academicYear: yearCtrl.text,
                    );
                await ref.read(authControllerProvider.notifier).refreshSessionUser();
                if (ctx.mounted) Navigator.of(ctx).pop();
              } on ApiException catch (e) {
                if (context.mounted) {
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(content: Text(e.localizedMessage(isArabic: s.isArabic))),
                  );
                }
              }
            },
            child: Text(s.save),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final user = ref.watch(authControllerProvider).user;
    final devicesAsync = ref.watch(myDevicesProvider);

    return Scaffold(
      appBar: AppBar(
        title: Text(s.navProfile),
        actions: [
          if (user != null)
            IconButton(
              onPressed: () => _showEditDialog(context, ref, user),
              icon: const Icon(Icons.edit_outlined),
            ),
          IconButton(
            onPressed: () => context.push('/settings'),
            icon: const Icon(Icons.settings_outlined),
          ),
        ],
      ),
      body: user == null
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(16),
              children: [
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      children: [
                        const CircleAvatar(
                          radius: 34,
                          backgroundColor: AppTheme.brandPrimary,
                          child: Icon(Icons.person_rounded, size: 36, color: Colors.white),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          user.fullName,
                          style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${user.studentProfile?.studentCode ?? ''} • ${user.phone}',
                          textDirection: TextDirection.ltr,
                          style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                        ),
                        if (user.studentProfile != null) ...[
                          const SizedBox(height: 4),
                          Text(
                            '${user.studentProfile!.university} — ${user.studentProfile!.academicYear}',
                            style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
                          ),
                        ],
                        const SizedBox(height: 12),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.center,
                          children: [
                            Text('${s.accountStatus}: ',
                                style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
                            StatusPill(status: user.status),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),

                const SizedBox(height: 16),

                // Bound Device Status Card
                Text(
                  s.deviceSecurityStatus,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                ),
                const SizedBox(height: 8),
                devicesAsync.when(
                  loading: () => const Card(
                    child: Padding(
                      padding: EdgeInsets.all(18),
                      child: Center(child: CircularProgressIndicator()),
                    ),
                  ),
                  error: (_, __) => const SizedBox.shrink(),
                  data: (devices) {
                    if (devices.isEmpty) {
                      return Card(
                        child: ListTile(
                          leading: const Icon(Icons.smartphone_rounded),
                          title: Text(s.emptyState),
                        ),
                      );
                    }
                    final active = devices.first;
                    return Card(
                      child: ListTile(
                        leading: const CircleAvatar(
                          backgroundColor: Color(0xFFDCFCE7),
                          child: Icon(Icons.smartphone_rounded, color: AppTheme.brandPrimary),
                        ),
                        title: Text(
                          '${active.deviceModel} (${active.platform} ${active.osVersion})',
                          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                        ),
                        subtitle: Padding(
                          padding: const EdgeInsets.only(top: 6),
                          child: Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              StatusPill(status: active.status),
                              StatusPill(status: active.attestationStatus),
                            ],
                          ),
                        ),
                      ),
                    );
                  },
                ),

                const SizedBox(height: 16),

                Card(
                  child: Column(
                    children: [
                      ListTile(
                        leading: const Icon(Icons.notifications_outlined),
                        title: Text(s.notificationsTitle),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () => context.push('/notifications'),
                      ),
                      const Divider(height: 1),
                      ListTile(
                        leading: const Icon(Icons.settings_outlined),
                        title: Text(s.settingsTitle),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () => context.push('/settings'),
                      ),
                    ],
                  ),
                ),

                const SizedBox(height: 20),

                OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(
                    foregroundColor: AppTheme.dangerRed,
                    side: const BorderSide(color: Color(0xFFFCA5A5)),
                  ),
                  onPressed: () => ref.read(authControllerProvider.notifier).logout(),
                  icon: const Icon(Icons.logout_rounded),
                  label: Text(s.logout),
                ),
              ],
            ),
    );
  }
}
