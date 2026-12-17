import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../data/models/bolum.dart';
import '../../../data/repositories/bolum_repository.dart';
import '../../../routing/routes.dart';
import '../../ads/consent_screen.dart';
import '../../ads/content_banner.dart';
import '../../core/content_states.dart';
import '../../core/tr_text.dart';
import '../view_models/bolum_view_models.dart';
import 'guide_text.dart';

/// Bölüm rehberi: ad, rehber metni, taban puan/program listesi.
///
/// Rota `ValueKey(slug)` ile kurulur; slug değişirse yeni ekran/ViewModel.
class BolumDetailScreen extends StatefulWidget {
  const BolumDetailScreen({super.key, required this.slug});

  final String slug;

  @override
  State<BolumDetailScreen> createState() => _BolumDetailScreenState();
}

class _BolumDetailScreenState extends State<BolumDetailScreen> {
  late final BolumDetailViewModel _viewModel = BolumDetailViewModel(
    context.read<BolumRepository>(),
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
          title: Text(_viewModel.data?.name ?? 'Bölüm'),
          actions: const [AdsMenuButton()],
        ),
        bottomNavigationBar: ContentBanner(
          location: '${Routes.departments}/${Uri.encodeComponent(widget.slug)}',
          contentReady: _viewModel.contentReady,
        ),
        body: ContentBody<BolumDetail>(
          viewModel: _viewModel,
          notFoundTitle: 'Rehber yok',
          notFoundMessage: 'Bu bölüm için henüz rehber yok.',
          notFoundBackLabel: 'Bölüm rehberine dön',
          onNotFoundBack: () =>
              context.canPop() ? context.pop() : context.go(Routes.departments),
          builder: (context, detail) =>
              _DetailBody(viewModel: _viewModel, detail: detail),
        ),
      ),
    );
  }
}

class _DetailBody extends StatelessWidget {
  const _DetailBody({required this.viewModel, required this.detail});

  final BolumDetailViewModel viewModel;
  final BolumDetail detail;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final programs = viewModel.programs;
    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Semantics(
                  header: true,
                  child: Text(
                    detail.name,
                    style: theme.textTheme.headlineSmall,
                  ),
                ),
                Text(
                  '${detail.programCount} üniversite programı',
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        ...buildGuideBlocks(context, detail.content),
                        const SizedBox(height: 8),
                        Text(
                          'Tanıtım yapay zekâ ile özetlenmiştir; resmi bilgi '
                          'için ilgili üniversiteye danışın.',
                          style: theme.textTheme.labelSmall,
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Semantics(
                  header: true,
                  child: Text(
                    '${detail.name} taban puanları'
                    '${detail.dataYili != null ? ' (${detail.dataYili} yerleştirme)' : ''}',
                    style: theme.textTheme.titleMedium,
                  ),
                ),
                const SizedBox(height: 8),
                _Filters(viewModel: viewModel),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Text(
                    '${viewModel.scoredCount} programın tabanı var'
                    '${programs.length - viewModel.scoredCount > 0 ? ' · ${programs.length - viewModel.scoredCount} program geçen yıl boş/veri yok' : ''}',
                    style: theme.textTheme.bodySmall,
                  ),
                ),
              ],
            ),
          ),
        ),
        if (programs.isEmpty)
          const SliverToBoxAdapter(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Center(child: Text('Bu filtreyle program yok.')),
            ),
          )
        else
          SliverList.builder(
            itemCount: programs.length,
            itemBuilder: (context, i) => _ProgramTile(program: programs[i]),
          ),
        const SliverToBoxAdapter(child: SizedBox(height: 24)),
      ],
    );
  }
}

class _Filters extends StatelessWidget {
  const _Filters({required this.viewModel});

  final BolumDetailViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextField(
          onChanged: (v) => viewModel.city = v,
          decoration: const InputDecoration(
            labelText: 'Şehir',
            prefixIcon: Icon(Icons.location_on_outlined),
            border: OutlineInputBorder(),
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 8,
          children: [
            for (final (value, label) in const [
              ('all', 'Tümü'),
              ('DEVLET', 'Devlet'),
              ('VAKIF', 'Vakıf'),
            ])
              ChoiceChip(
                label: Text(label),
                selected: viewModel.type == value,
                onSelected: (_) => viewModel.type = value,
              ),
          ],
        ),
      ],
    );
  }
}

class _ProgramTile extends StatelessWidget {
  const _ProgramTile({required this.program});

  final BolumProgram program;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final score = program.baseScore?.toStringAsFixed(2) ?? '—';
    final rank =
        (program.baseRank == null
            ? null
            : formatThousands(program.baseRank!)) ??
        '—';
    final quota = program.quota?.toString() ?? '—';
    final extras = [
      if (RegExp(
        'burslu|ücretsiz',
        caseSensitive: false,
      ).hasMatch(program.scholarship))
        program.scholarship,
      if (program.educationLanguage.isNotEmpty &&
          program.educationLanguage != 'Türkçe')
        program.educationLanguage,
    ];
    return Semantics(
      container: true,
      label:
          '${program.universityName}, ${program.city}. Taban puan $score, '
          'sıralama $rank, kontenjan $quota.',
      child: ExcludeSemantics(
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 64),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        program.universityName,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      Text(
                        [program.city, ...extras].join(' · '),
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 12),
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(
                      score,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: theme.colorScheme.primary,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                    Text(
                      'Sıra $rank · Kont. $quota',
                      style: theme.textTheme.labelSmall,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
