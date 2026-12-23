import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/networking/api_exception.dart';
import '../../authentication/presentation/auth_controller.dart';

class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key});

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _nameCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController(text: '+20');
  final _emailCtrl = TextEditingController();
  final _passwordCtrl = TextEditingController();
  final _universityCtrl = TextEditingController();
  final _facultyCtrl = TextEditingController();
  final _yearCtrl = TextEditingController();
  bool _obscure = true;
  String? _errorText;

  @override
  void dispose() {
    _nameCtrl.dispose();
    _phoneCtrl.dispose();
    _emailCtrl.dispose();
    _passwordCtrl.dispose();
    _universityCtrl.dispose();
    _facultyCtrl.dispose();
    _yearCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() => _errorText = null);

    try {
      await ref.read(authControllerProvider.notifier).register(
            fullName: _nameCtrl.text,
            phone: _phoneCtrl.text,
            email: _emailCtrl.text,
            password: _passwordCtrl.text,
            university: _universityCtrl.text,
            faculty: _facultyCtrl.text,
            academicYear: _yearCtrl.text,
          );
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _errorText = e.localizedMessage(isArabic: AppStrings.of(context).isArabic));
    } catch (_) {
      if (!mounted) return;
      setState(
        () => _errorText = AppStrings.of(context).isArabic
            ? 'تعذر إنشاء الحساب حالياً.'
            : 'Registration failed.',
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final isBusy = ref.watch(authControllerProvider).isBusy;

    return Scaffold(
      appBar: AppBar(title: Text(s.registerTitle)),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  s.registerSubtitle,
                  style: Theme.of(context)
                      .textTheme
                      .bodyMedium
                      ?.copyWith(color: Colors.grey.shade600),
                ),
                const SizedBox(height: 20),
                if (_errorText != null) ...[
                  Container(
                    padding: const EdgeInsets.all(14),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEE2E2),
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Text(
                      _errorText!,
                      style: const TextStyle(color: Color(0xFF991B1B), fontWeight: FontWeight.w600),
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                TextFormField(
                  controller: _nameCtrl,
                  decoration: InputDecoration(
                    labelText: s.fullName,
                    prefixIcon: const Icon(Icons.person_outline_rounded),
                  ),
                  validator: (v) => (v == null || v.trim().length < 3) ? s.fullName : null,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _phoneCtrl,
                  textDirection: TextDirection.ltr,
                  keyboardType: TextInputType.phone,
                  decoration: InputDecoration(
                    labelText: s.phone,
                    prefixIcon: const Icon(Icons.phone_outlined),
                  ),
                  validator: (v) {
                    final cleaned = (v ?? '').trim();
                    if (!RegExp(r'^\+[1-9]\d{7,14}$').hasMatch(cleaned)) {
                      return s.isArabic
                          ? 'أدخل رقم الهاتف بالصيغة الدولية مثل +201012345678'
                          : 'Enter valid E.164 phone (e.g. +201012345678)';
                    }
                    return null;
                  },
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _emailCtrl,
                  textDirection: TextDirection.ltr,
                  keyboardType: TextInputType.emailAddress,
                  decoration: InputDecoration(
                    labelText: s.emailOptional,
                    prefixIcon: const Icon(Icons.email_outlined),
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _passwordCtrl,
                  obscureText: _obscure,
                  decoration: InputDecoration(
                    labelText: s.password,
                    prefixIcon: const Icon(Icons.lock_outline_rounded),
                    suffixIcon: IconButton(
                      onPressed: () => setState(() => _obscure = !_obscure),
                      icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                    ),
                  ),
                  validator: (v) => (v == null || v.length < 8)
                      ? (s.isArabic ? '8 أحرف على الأقل' : 'At least 8 characters')
                      : null,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _universityCtrl,
                  decoration: InputDecoration(
                    labelText: s.university,
                    prefixIcon: const Icon(Icons.account_balance_outlined),
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty) ? s.university : null,
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _facultyCtrl,
                  decoration: InputDecoration(
                    labelText: s.faculty,
                    prefixIcon: const Icon(Icons.science_outlined),
                  ),
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _yearCtrl,
                  decoration: InputDecoration(
                    labelText: s.academicYear,
                    prefixIcon: const Icon(Icons.school_outlined),
                  ),
                  validator: (v) => (v == null || v.trim().isEmpty) ? s.academicYear : null,
                ),
                const SizedBox(height: 24),
                FilledButton(
                  onPressed: isBusy ? null : _submit,
                  child: isBusy
                      ? const SizedBox(
                          width: 22,
                          height: 22,
                          child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                        )
                      : Text(s.registerTitle),
                ),
                const SizedBox(height: 12),
                TextButton(
                  onPressed: () => context.go('/login'),
                  child: Text(s.haveAccount),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
