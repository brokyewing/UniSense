import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../data/repositories/ozet_repository.dart';
import '../../../routing/routes.dart';
import '../../ads/consent_screen.dart';
import '../../ads/content_banner.dart';
import '../../core/content_states.dart';
import '../../core/tr_text.dart';
import '../view_models/ozet_view_models.dart';

/// Özet detayı: maddeler, konu anlatımı, çözümlü örnekler, sık hatalar, ilgili.
///
/// Rota `ValueKey(slug)` ile kurulur; slug değişirse yeni ekran/ViewModel.
class OzetDetailScreen extends StatefulWidget {
  const OzetDetailScreen({super.key, required this.slug});

  final String slug;

  @override
  State<OzetDetailScreen> createState() => _OzetDetailScreenState();
}

class _OzetDetailScreenState extends State<OzetDetailScreen> {
  late final OzetDetailViewModel _viewModel = OzetDetailViewModel(
    context.read<OzetRepository>(),
    slug: widget.slug,
  );

  @override
  void dispose() {
    _viewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _viewModel,
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          title: Text(_viewModel.data?.kart.baslik ?? 'Özet'),
          actions: const [AdsMenuButton()],
        ),
        bottomNavigationBar: ContentBanner(
          location: '/ozet/${Uri.encodeComponent(widget.slug)}',
          contentReady: _viewModel.contentReady,
        ),
        body: ContentBody<OzetDetailData>(
          viewModel: _viewModel,
          notFoundTitle: 'Özet bulunamadı',
          notFoundMessage: 'Bu özet bulunamadı.',
          notFoundBackLabel: 'Formül özetlerine dön',
          onNotFoundBack: () =>
              context.canPop() ? context.pop() : context.go(Routes.summaries),
          builder: (context, data) => _DetailBody(data: data),
        ),
      ),
    );
  }
}

class _DetailBody extends StatelessWidget {
  const _DetailBody({required this.data});

  final OzetDetailData data;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final kart = data.kart;
    final mono = theme.textTheme.bodyMedium?.copyWith(fontFamily: 'monospace');

    Widget heading(String text) => Padding(
      padding: const EdgeInsets.only(top: 24, bottom: 8),
      child: Semantics(
        header: true,
        child: Text(text, style: theme.textTheme.titleLarge),
      ),
    );

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(
          trUpper('${kart.ders} · ${kart.seviye}'),
          style: theme.textTheme.labelMedium?.copyWith(
            color: theme.colorScheme.secondary,
            letterSpacing: 1,
          ),
        ),
        const SizedBox(height: 4),
        Semantics(
          header: true,
          child: Text(kart.baslik, style: theme.textTheme.headlineSmall),
        ),
        const SizedBox(height: 4),
        Text(kart.ozet, style: theme.textTheme.bodyMedium),
        const SizedBox(height: 12),
        for (final m in kart.maddeler)
          Container(
            margin: const EdgeInsets.only(bottom: 6),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: theme.colorScheme.surfaceContainerHigh,
              borderRadius: BorderRadius.circular(8),
            ),
            child: Text(m, style: mono),
          ),
        if (kart.aciklama.isNotEmpty) ...[
          heading('Konu anlatımı'),
          for (final p in kart.aciklama)
            Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: Text(p, style: theme.textTheme.bodyMedium),
            ),
        ],
        if (kart.ornekler.isNotEmpty) ...[
          heading('Çözümlü örnekler'),
          for (final (i, o) in kart.ornekler.indexed)
            Card(
              margin: const EdgeInsets.only(bottom: 12),
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Örnek ${i + 1}',
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: theme.colorScheme.secondary,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(o.soru),
                    const SizedBox(height: 8),
                    for (final (j, s) in o.cozum.indexed)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 2),
                        child: Text('${j + 1}. $s'),
                      ),
                    const SizedBox(height: 8),
                    Text.rich(
                      TextSpan(
                        children: [
                          const TextSpan(
                            text: 'Cevap: ',
                            style: TextStyle(fontWeight: FontWeight.w700),
                          ),
                          TextSpan(text: o.cevap),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
        if (kart.sikHatalar.isNotEmpty) ...[
          heading('Sık yapılan hatalar'),
          for (final h in kart.sikHatalar)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text('•  $h'),
            ),
        ],
        if (kart.ilgili.isNotEmpty) ...[
          heading('İlgili özetler'),
          for (final s in kart.ilgili)
            ListTile(
              minTileHeight: 48,
              contentPadding: EdgeInsets.zero,
              title: Text(
                data.titles[s] ?? s,
                style: TextStyle(color: theme.colorScheme.secondary),
              ),
              trailing: const Icon(Icons.chevron_right),
              // Yeni detay `push` ile açılır; geri tuşu önceki özete döner.
              onTap: () => context.push('/ozet/${Uri.encodeComponent(s)}'),
            ),
        ],
        const SizedBox(height: 16),
        Text(
          'Temel formül seçkisidir — her zaman kendi kaynağınla teyit et.',
          style: theme.textTheme.labelSmall,
        ),
      ],
    );
  }
}
