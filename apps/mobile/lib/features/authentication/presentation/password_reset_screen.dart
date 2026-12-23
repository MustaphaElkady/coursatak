import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../data/auth_repository.dart';

class PasswordResetScreen extends ConsumerStatefulWidget {
  const PasswordResetScreen({super.key});

  @override
  ConsumerState<PasswordResetScreen> createState() => _PasswordResetScreenState();
}

class _PasswordResetScreenState extends ConsumerState<PasswordResetScreen> {
  final _identifierCtrl = TextEditingController();
  final _tokenCtrl = TextEditingController();
  final _newPassCtrl = TextEditingController();
  bool _requested = false;
  bool _loading = false;
  String? _statusMessage;

  @override
  void dispose() {
    _identifierCtrl.dispose();
    _tokenCtrl.dispose();
    _newPassCtrl.dispose();
    super.dispose();
  }

  Future<void> _requestReset() async {
    if (_identifierCtrl.text.trim().isEmpty) return;
    setState(() {
      _loading = true;
      _statusMessage = null;
    });
    try {
      await ref.read(authRepositoryProvider).requestPasswordReset(_identifierCtrl.text);
      if (!mounted) return;
      setState(() {
        _requested = true;
        _statusMessage = AppStrings.of(context).isArabic
            ? 'إذا كان الحساب مسجلاً ومفعلاً فسيصلك رمز إعادة التعيين.'
            : 'If an active account matches, a reset token has been dispatched.';
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _statusMessage = e.localizedMessage(isArabic: AppStrings.of(context).isArabic));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _confirmReset() async {
    if (_tokenCtrl.text.trim().isEmpty || _newPassCtrl.text.length < 8) return;
    setState(() {
      _loading = true;
      _statusMessage = null;
    });
    try {
      await ref.read(authRepositoryProvider).confirmPasswordReset(
            token: _tokenCtrl.text,
            newPassword: _newPassCtrl.text,
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            AppStrings.of(context).isArabic
                ? 'تم تغيير كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.'
                : 'Password updated. You can now sign in.',
          ),
        ),
      );
      Navigator.of(context).pop();
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _statusMessage = e.localizedMessage(isArabic: AppStrings.of(context).isArabic));
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    return Scaffold(
      appBar: AppBar(title: Text(s.forgotPassword)),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_statusMessage != null) ...[
              Card(
                color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.08),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Text(_statusMessage!, style: const TextStyle(fontWeight: FontWeight.w600)),
                ),
              ),
              const SizedBox(height: 16),
            ],
            TextField(
              controller: _identifierCtrl,
              textDirection: TextDirection.ltr,
              decoration: InputDecoration(labelText: s.identifier),
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: _loading ? null : _requestReset,
              child: Text(s.isArabic ? 'إرسال رمز الاستعادة' : 'Request Reset Token'),
            ),
            if (_requested) ...[
              const SizedBox(height: 28),
              const Divider(),
              const SizedBox(height: 20),
              TextField(
                controller: _tokenCtrl,
                textDirection: TextDirection.ltr,
                decoration: InputDecoration(
                  labelText: s.isArabic ? 'رمز إعادة التعيين' : 'Reset Token',
                ),
              ),
              const SizedBox(height: 14),
              TextField(
                controller: _newPassCtrl,
                obscureText: true,
                decoration: InputDecoration(
                  labelText: s.isArabic ? 'كلمة المرور الجديدة (8 أحرف فأكثر)' : 'New Password (8+ chars)',
                ),
              ),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: _loading ? null : _confirmReset,
                child: Text(s.isArabic ? 'تأكيد كلمة المرور الجديدة' : 'Confirm New Password'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
