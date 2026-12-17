import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../data/models/ozet.dart';
import '../../../data/repositories/ozet_repository.dart';
import '../../ads/consent_screen.dart';
import '../../core/content_states.dart';
import '../../core/tr_text.dart';
import '../view_models/ozet_view_models.dart';

/// Formül/konu özetleri: ders filtresi + derse göre gruplu liste.
class OzetListScreen extends StatefulWidget {
  const OzetListScreen({super.key});

  @override
  State<OzetListScreen> createState() => _OzetListScreenState();
}

class _OzetListScreenState extends State<OzetListScreen> {
  late final OzetListViewModel _viewModel = OzetListViewModel(
    context.read<OzetRepository>(),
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
          title: const Text('Formül Özetleri'),
          actions: const [AdsMenuButton()],
        ),
        body: ContentBody<OzetListe>(
          viewModel: _viewModel,
          builder: (context, liste) =>
              _ListBody(viewModel: _viewModel, notLine: liste.notLine),
        ),
      ),
    );
  }
}

class _ListBody extends StatelessWidget {
  const _ListBody({required this.viewModel, required this.notLine});

  final OzetListViewModel viewModel;
  final String notLine;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final groups = viewModel.groups;
    // Filtre çubuğu + (başlık | kart)lar + alt not: tek tembel liste.
    final rows = <Object>[
      for (final g in groups) ...[g.ders, ...g.kartlar],
    ];
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: Align(
            alignment: Alignment.centerLeft,
            child: Wrap(
              spacing: 8,
              runSpacing: 4,
              children: [
                ChoiceChip(
                  label: const Text('Tümü'),
                  selected: viewModel.ders == null,
                  onSelected: (_) => viewModel.ders = null,
                ),
                for (final d in viewModel.dersler)
                  ChoiceChip(
                    label: Text(d),
                    selected: viewModel.ders == d,
                    onSelected: (_) => viewModel.ders = d,
                  ),
              ],
            ),
          ),
        ),
        Expanded(
          child: rows.isEmpty
              ? const Center(child: Text('Bu ders için özet henüz yok.'))
              : ListView.builder(
                  padding: const EdgeInsets.only(bottom: 16),
                  itemCount: rows.length + 1,
                  itemBuilder: (context, i) {
                    if (i == rows.length) {
                      return Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(
                          notLine,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.labelSmall,
                        ),
                      );
                    }
                    final row = rows[i];
                    if (row is String) {
                      return Semantics(
                        header: true,
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
                          child: Text(
                            trUpper(row),
                            style: theme.textTheme.labelMedium?.copyWith(
                              color: theme.colorScheme.secondary,
                              letterSpacing: 1,
                            ),
                          ),
                        ),
                      );
                    }
                    return _KartTile(kart: row as OzetKart);
                  },
                ),
        ),
      ],
    );
  }
}

class _KartTile extends StatelessWidget {
  const _KartTile({required this.kart});

  final OzetKart kart;

  @override
  Widget build(BuildContext context) {
    return ListTile(
      minTileHeight: 64,
      title: Text(kart.baslik),
      subtitle: Text('${kart.konu} · ${kart.seviye}'),
      trailing: const Icon(Icons.chevron_right),
      // Detay `push` ile açılır: geri tuşu listeye döner (ADR-3).
      onTap: () => context.push('/ozet/${Uri.encodeComponent(kart.slug)}'),
    );
  }
}
