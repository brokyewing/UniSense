import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../data/models/bolum.dart';
import '../../../data/repositories/bolum_repository.dart';
import '../../../routing/routes.dart';
import '../../ads/consent_screen.dart';
import '../../core/content_states.dart';
import '../../core/tr_text.dart';
import '../view_models/bolum_view_models.dart';

/// Bölüm kataloğu: arama kutusu + kategoriye göre gruplu liste.
class BolumCatalogScreen extends StatefulWidget {
  const BolumCatalogScreen({super.key});

  @override
  State<BolumCatalogScreen> createState() => _BolumCatalogScreenState();
}

class _BolumCatalogScreenState extends State<BolumCatalogScreen> {
  late final BolumCatalogViewModel _viewModel = BolumCatalogViewModel(
    context.read<BolumRepository>(),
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
          title: const Text('Bölüm Rehberi'),
          actions: const [AdsMenuButton()],
        ),
        body: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
              child: TextField(
                onChanged: (v) => _viewModel.query = v,
                textInputAction: TextInputAction.search,
                decoration: const InputDecoration(
                  prefixIcon: Icon(Icons.search),
                  hintText: 'Bölüm ara — örn: bilgisayar, hemşirelik…',
                  border: OutlineInputBorder(),
                ),
              ),
            ),
            Expanded(
              child: ContentBody<BolumCatalog>(
                viewModel: _viewModel,
                builder: (context, _) => _CatalogList(viewModel: _viewModel),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _CatalogList extends StatelessWidget {
  const _CatalogList({required this.viewModel});

  final BolumCatalogViewModel viewModel;

  @override
  Widget build(BuildContext context) {
    final groups = viewModel.groups;
    if (groups.isEmpty) {
      return const Center(child: Text('Aramana uyan bölüm yok.'));
    }
    // Başlık + satırlar tek düz liste: 600+ satır tembel (lazy) çizilir.
    final rows = <Object>[
      for (final g in groups) ...[g.label, ...g.items],
    ];
    final total = viewModel.filtered.length;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 4),
          child: Text(
            '$total bölüm',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ),
        Expanded(
          child: ListView.builder(
            itemCount: rows.length,
            itemBuilder: (context, i) {
              final row = rows[i];
              if (row is String) return _GroupHeader(label: row);
              return _BolumTile(item: row as BolumSummary);
            },
          ),
        ),
      ],
    );
  }
}

class _GroupHeader extends StatelessWidget {
  const _GroupHeader({required this.label});

  final String label;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Semantics(
      header: true,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 4),
        child: Text(
          trUpper(label),
          style: theme.textTheme.labelMedium?.copyWith(
            color: theme.colorScheme.secondary,
            letterSpacing: 1,
          ),
        ),
      ),
    );
  }
}

class _BolumTile extends StatelessWidget {
  const _BolumTile({required this.item});

  final BolumSummary item;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListTile(
      minTileHeight: 64,
      title: Text(item.name, maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(
        '${item.programCount} program · ${item.summary}',
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
        style: theme.textTheme.bodySmall,
      ),
      trailing: const Icon(Icons.chevron_right),
      // Detay `push` ile açılır: geri tuşu kataloğa döner (ADR-3).
      onTap: () => context.push(
        '${Routes.departments}/${Uri.encodeComponent(item.slug)}',
      ),
    );
  }
}
