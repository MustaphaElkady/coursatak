import 'dart:async';
import 'dart:math';

import 'package:material_ui/material_ui.dart';

import '../../../shared/models/drm_models.dart';

/// Dynamic moving personalized watermark rendered over BOTH online and offline DRM video.
/// - Powered strictly by server-signed [SignedWatermarkModel] metadata (zero network polling).
/// - Uses [IgnorePointer] so underlying video player controls remain fully interactive.
/// - Generates a unique randomized movement trajectory per playback session.
class DynamicWatermarkOverlay extends StatefulWidget {
  const DynamicWatermarkOverlay({
    super.key,
    required this.watermark,
    this.lessonTitle,
    this.moveInterval = const Duration(seconds: 5),
    this.randomSeed,
  });

  final SignedWatermarkModel watermark;
  final String? lessonTitle;
  final Duration moveInterval;
  final int? randomSeed;

  @override
  State<DynamicWatermarkOverlay> createState() => _DynamicWatermarkOverlayState();
}

class _DynamicWatermarkOverlayState extends State<DynamicWatermarkOverlay> {
  late final Random _random;
  late Alignment _alignment;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _random = Random(
      widget.randomSeed ??
          (DateTime.now().microsecondsSinceEpoch ^ widget.watermark.sessionTag.hashCode),
    );
    _alignment = _nextSafeAlignment();
    _timer = Timer.periodic(widget.moveInterval, (_) {
      if (!mounted) return;
      setState(() {
        _alignment = _nextSafeAlignment();
      });
    });
  }

  Alignment _nextSafeAlignment() {
    // Keep watermark inside safe margins away from native player seekbar/close edges.
    final x = (_random.nextDouble() * 1.64) - 0.82; // [-0.82, 0.82]
    final y = (_random.nextDouble() * 1.44) - 0.72; // [-0.72, 0.72]
    return Alignment(x, y);
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final wm = widget.watermark;
    return IgnorePointer(
      child: SizedBox.expand(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: AnimatedAlign(
            duration: const Duration(milliseconds: 650),
            curve: Curves.easeInOutCubic,
            alignment: _alignment,
            child: Container(
              key: const Key('dynamic_watermark_badge'),
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
              decoration: BoxDecoration(
                color: Colors.black.withValues(alpha: 0.30),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${wm.displayName} • ${wm.studentCode}',
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.62),
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                      shadows: const [
                        Shadow(color: Colors.black87, blurRadius: 3),
                      ],
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    '${wm.maskedPhone} • ${wm.sessionTag}',
                    textDirection: TextDirection.ltr,
                    style: TextStyle(
                      color: Colors.white.withValues(alpha: 0.56),
                      fontSize: 10,
                      fontFamily: 'monospace',
                      fontWeight: FontWeight.w600,
                      shadows: const [
                        Shadow(color: Colors.black87, blurRadius: 3),
                      ],
                    ),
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
