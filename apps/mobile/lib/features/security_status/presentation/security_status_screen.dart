import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../authentication/presentation/auth_controller.dart';

/// Dedicated Arabic RTL security block screen shown whenever backend rejects
/// an account (SUSPENDED/BANNED/REJECTED) or a device installation
/// (DEVICE_UNRECOGNIZED_HOLD / DEVICE_AUTO_BANNED / DEVICE_REVOKED / DEVICE_BLOCKED).
class SecurityStatusScreen extends ConsumerWidget {
  const SecurityStatusScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final s = AppStrings.of(context);
    final auth = ref.watch(authControllerProvider);
    final err = auth.securityError;

    final isHoldForAdmin = err?.code == ApiErrorCodes.deviceUnrecognizedHold;
    final headline = switch (err?.code) {
      ApiErrorCodes.deviceUnrecognizedHold => s.isArabic
          ? 'تم إيقاف الدخول من جهاز جديد بانتظار مراجعة الإدارة'
          : 'Unrecognized Device — Pending Admin Review',
      ApiErrorCodes.deviceAutoBanned || ApiErrorCodes.authAccountBanned => s.isArabic
          ? 'تم حظر الحساب نهائياً'
          : 'Account Permanently Banned',
      ApiErrorCodes.deviceRevoked => s.isArabic
          ? 'تم إلغاء ارتباط هذا الجهاز'
          : 'Device Binding Revoked',
      ApiErrorCodes.authAccountSuspended => s.isArabic
          ? 'الحساب موقوف مؤقتاً'
          : 'Account Temporarily Suspended',
      ApiErrorCodes.authAccountRejected => s.isArabic
          ? 'تم رفض طلب التسجيل'
          : 'Registration Rejected',
      _ => s.securityBlockedTitle,
    };

    final bodyText = err?.localizedMessage(isArabic: s.isArabic) ??
        (s.isArabic
            ? 'تعذر التحقق من صلاحية الحساب أو الجهاز المرتبط.'
            : 'Account or bound device verification failed.');

    return Scaffold(
      appBar: AppBar(title: Text(s.securityBlockedTitle)),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minHeight: (constraints.maxHeight - 48).clamp(0.0, double.infinity),
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Center(
                    child: CircleAvatar(
                      radius: 46,
                      backgroundColor: isHoldForAdmin
                          ? const Color(0xFFFEF3C7)
                          : const Color(0xFFFEE2E2),
                      child: Icon(
                        isHoldForAdmin ? Icons.devices_other_rounded : Icons.gpp_bad_rounded,
                        size: 46,
                        color: isHoldForAdmin
                            ? const Color(0xFFD97706)
                            : const Color(0xFFDC2626),
                      ),
                    ),
                  ),
                  const SizedBox(height: 22),
                  Text(
                    headline,
                    textAlign: TextAlign.center,
                    style: Theme.of(context)
                        .textTheme
                        .headlineSmall
                        ?.copyWith(fontWeight: FontWeight.w800),
                  ),
                  const SizedBox(height: 12),
                  Text(
                    bodyText,
                    textAlign: TextAlign.center,
                    style: Theme.of(context)
                        .textTheme
                        .bodyMedium
                        ?.copyWith(color: Colors.grey.shade700, height: 1.65),
                  ),
                  if (err != null) ...[
                    const SizedBox(height: 18),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          children: [
                            Text(
                              s.isArabic ? 'رمز الحالة الأمنية' : 'Security Code',
                              style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                            ),
                            const SizedBox(height: 4),
                            Text(
                              err.code,
                              textDirection: TextDirection.ltr,
                              style: const TextStyle(
                                fontFamily: 'monospace',
                                fontWeight: FontWeight.w700,
                                fontSize: 13,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: 28),
                  FilledButton(
                    onPressed: () => ref.read(authControllerProvider.notifier).logout(),
                    child: Text(s.backToLogin),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
