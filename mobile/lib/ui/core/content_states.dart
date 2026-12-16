import 'dart:async';

import 'package:flutter/material.dart';

import '../../data/repositories/cached_json.dart';
import 'content_view_model.dart';

/// Yükleme 5 sn'yi geçince gösterilen uyarı (Render soğuk başlangıcı).
const slowLoadMessage = 'Sunucu uyanıyor, biraz sürebilir.';
const slowLoadAfter = Duration(seconds: 5);

/// ViewModel durumuna göre yükleniyor / hata / bulunamadı / içerik gösterir.
class ContentBody<T> extends StatelessWidget {
  const ContentBody({
    super.key,
    required this.viewModel,
    required this.builder,
    this.notFoundTitle = 'Bulunamadı',
    this.notFoundMessage = 'Aradığın içerik bulunamadı.',
    this.onNotFoundBack,
    this.notFoundBackLabel = 'Geri dön',
  });

  final ContentViewModel<T> viewModel;
  final Widget Function(BuildContext context, T data) builder;
  final String notFoundTitle;
  final String notFoundMessage;
  final VoidCallback? onNotFoundBack;
  final String notFoundBackLabel;

  @override
  Widget build(BuildContext context) {
    switch (viewModel.status) {
      case ContentStatus.loading:
        return const LoadingSkeleton();
      case ContentStatus.error:
        return ErrorState(
          kind: viewModel.failure ?? FailureKind.server,
          onRetry: viewModel.retry,
        );
      case ContentStatus.notFound:
        return NotFoundState(
          title: notFoundTitle,
          message: notFoundMessage,
          backLabel: notFoundBackLabel,
          onBack: onNotFoundBack,
        );
      case ContentStatus.content:
        return builder(context, viewModel.data as T);
    }
  }
}

/// Sabit yükseklikli yer tutucular; 5 sn sonra "sunucu uyanıyor" mesajı.
class LoadingSkeleton extends StatefulWidget {
  const LoadingSkeleton({super.key});

  @override
  State<LoadingSkeleton> createState() => _LoadingSkeletonState();
}

class _LoadingSkeletonState extends State<LoadingSkeleton> {
  Timer? _timer;
  bool _slow = false;

  @override
  void initState() {
    super.initState();
    _timer = Timer(slowLoadAfter, () {
      if (mounted) setState(() => _slow = true);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Semantics(
      label: _slow ? 'Yükleniyor. $slowLoadMessage' : 'Yükleniyor',
      liveRegion: true,
      child: ExcludeSemantics(
        child: ListView(
          // Kaydırılmaz ama taşmaz: kısa ekranda fazla satır kırpılır.
          physics: const NeverScrollableScrollPhysics(),
          padding: const EdgeInsets.all(16),
          children: [
            if (_slow)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text(
                  slowLoadMessage,
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyMedium
                      ?.copyWith(color: scheme.secondary),
                ),
              ),
            for (var i = 0; i < 6; i++)
              Container(
                height: 72,
                margin: const EdgeInsets.only(bottom: 12),
                decoration: BoxDecoration(
                  color: scheme.surfaceContainerHigh,
                  borderRadius: BorderRadius.circular(12),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

/// Hata + "Yeniden dene" düğmesi.
class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.kind, required this.onRetry});

  final FailureKind kind;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final message = kind == FailureKind.network
        ? 'Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.'
        : 'Sunucu şu an yanıt veremiyor. Biraz sonra tekrar dene.';
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              kind == FailureKind.network ? Icons.wifi_off : Icons.cloud_off,
              size: 40,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            const SizedBox(height: 16),
            FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
              onPressed: onRetry,
              child: const Text('Yeniden dene'),
            ),
          ],
        ),
      ),
    );
  }
}

/// İçerik yok (404) ekranı; hatadan ayrıdır.
class NotFoundState extends StatelessWidget {
  const NotFoundState({
    super.key,
    required this.title,
    required this.message,
    required this.backLabel,
    this.onBack,
  });

  final String title;
  final String message;
  final String backLabel;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(
              Icons.search_off,
              size: 40,
              color: theme.colorScheme.onSurfaceVariant,
            ),
            const SizedBox(height: 12),
            Text(title, style: theme.textTheme.titleMedium),
            const SizedBox(height: 4),
            Text(message, textAlign: TextAlign.center),
            if (onBack != null) ...[
              const SizedBox(height: 16),
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(48, 48),
                ),
                onPressed: onBack,
                child: Text(backLabel),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
