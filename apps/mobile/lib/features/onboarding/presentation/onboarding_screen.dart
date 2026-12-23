import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/localization/app_strings.dart';
import '../../../core/theme/app_theme.dart';
import '../../authentication/presentation/auth_controller.dart';

class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final PageController _controller = PageController();
  int _index = 0;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final s = AppStrings.of(context);
    final slides = [
      (
        icon: Icons.science_rounded,
        title: s.isArabic ? 'الكيمياء الجامعية بمنهجية منظمة' : 'Structured University Chemistry',
        body: s.isArabic
            ? 'محاضرات مسجلة عالية الجودة، أبواب مرتبة، ومذكرات PDF شاملة مع نخبة المحاضرين.'
            : 'Recorded university lectures, structured chapters, and downloadable PDF notes with top instructors.',
      ),
      (
        icon: Icons.verified_user_rounded,
        title: s.isArabic ? 'حساب مرتبط بجهازك بأمان كامل' : 'Secure Single-Device Protection',
        body: s.isArabic
            ? 'يرتبط حسابك بجهازك الموثق لحماية المحتوى التعليمي ومجهود المحاضرين وضمان تجربة موثوقة.'
            : 'Your account binds cryptographically to your verified device to protect educational content.',
      ),
      (
        icon: Icons.school_rounded,
        title: s.isArabic ? 'متابعة مستمرة وتعدد التخصصات' : 'Track Progress Across Subjects',
        body: s.isArabic
            ? 'تابع نسبة إنجازك في كل محاضرة وتصفح كورسات الكيمياء والتخصصات العلمية المتجددة.'
            : 'Track lecture completion progress and browse Chemistry plus expanding university subjects.',
      ),
    ];

    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            children: [
              Align(
                alignment: AlignmentDirectional.centerEnd,
                child: TextButton(
                  onPressed: () =>
                      ref.read(authControllerProvider.notifier).completeOnboarding(),
                  child: Text(s.skip),
                ),
              ),
              Expanded(
                child: PageView.builder(
                  controller: _controller,
                  itemCount: slides.length,
                  onPageChanged: (i) => setState(() => _index = i),
                  itemBuilder: (context, i) {
                    final item = slides[i];
                    return Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Container(
                          width: 120,
                          height: 120,
                          decoration: BoxDecoration(
                            color: AppTheme.brandPrimary.withValues(alpha: 0.12),
                            shape: BoxShape.circle,
                          ),
                          child: Icon(item.icon, size: 58, color: AppTheme.brandPrimary),
                        ),
                        const SizedBox(height: 32),
                        Text(
                          item.title,
                          textAlign: TextAlign.center,
                          style: Theme.of(context)
                              .textTheme
                              .headlineSmall
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 14),
                        Text(
                          item.body,
                          textAlign: TextAlign.center,
                          style: Theme.of(context)
                              .textTheme
                              .bodyLarge
                              ?.copyWith(color: Colors.grey.shade600, height: 1.6),
                        ),
                      ],
                    );
                  },
                ),
              ),
              Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: List.generate(
                  slides.length,
                  (i) => AnimatedContainer(
                    duration: const Duration(milliseconds: 220),
                    margin: const EdgeInsets.symmetric(horizontal: 4),
                    height: 8,
                    width: _index == i ? 28 : 8,
                    decoration: BoxDecoration(
                      color: _index == i ? AppTheme.brandPrimary : Colors.grey.shade300,
                      borderRadius: BorderRadius.circular(99),
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 28),
              FilledButton(
                onPressed: () {
                  if (_index < slides.length - 1) {
                    _controller.nextPage(
                      duration: const Duration(milliseconds: 280),
                      curve: Curves.easeOut,
                    );
                  } else {
                    ref.read(authControllerProvider.notifier).completeOnboarding();
                  }
                },
                child: Text(_index < slides.length - 1 ? s.next : s.getStarted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
