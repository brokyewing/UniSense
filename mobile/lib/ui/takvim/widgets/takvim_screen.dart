import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../data/models/takvim.dart';
import '../../../data/repositories/takvim_repository.dart';
import '../../../routing/routes.dart';
import '../../ads/consent_screen.dart';
import '../../ads/content_banner.dart';
import '../../core/content_states.dart';
import '../view_models/takvim_view_model.dart';

/// Sınav takvimi: etkinlikler ve kalan gün.
class TakvimScreen extends StatefulWidget {
  const TakvimScreen({super.key});

  @override
  State<TakvimScreen> createState() => _TakvimScreenState();
}

class _TakvimScreenState extends State<TakvimScreen>
    with WidgetsBindingObserver {
  late final TakvimViewModel _viewModel = TakvimViewModel(
    context.read<TakvimRepository>(),
    clock: context.read<DateTime Function()>(),
  );

  Timer? _dayTimer;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _scheduleDayChange();
  }

  /// Uygulama ön plandayken gün değişirse (gece yarısı) günleri yeniden çizer;
  /// sekmeler `IndexedStack`'te canlı kaldığından sekmeye dönüşte de güncel olur.
  void _scheduleDayChange() {
    _dayTimer?.cancel();
    _dayTimer = Timer(_viewModel.untilNextDay(), () {
      _viewModel.onDayChanged();
      _scheduleDayChange();
    });
  }

  /// Ön plana dönünce takvimi tazele ve kalan günleri yeniden hesapla.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _viewModel.onResume();
      _scheduleDayChange(); // saat/saat dilimi değişmiş olabilir
    }
  }

  @override
  void dispose() {
    _dayTimer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    _viewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _viewModel,
      builder: (context, _) => Scaffold(
        appBar: AppBar(
          title: const Text('Sınav Takvimi'),
          actions: const [AdsMenuButton()],
        ),
        bottomNavigationBar: ContentBanner(
          location: Routes.calendar,
          contentReady: _viewModel.contentReady,
        ),
        body: ContentBody<TakvimData>(
          viewModel: _viewModel,
          builder: (context, data) {
            final items = _viewModel.events;
            if (items.isEmpty) {
              return const Center(child: Text('Yaklaşan etkinlik yok.'));
            }
            return ListView.builder(
              padding: const EdgeInsets.symmetric(vertical: 8),
              itemCount: items.length,
              itemBuilder: (context, i) => _EventTile(item: items[i]),
            );
          },
        ),
      ),
    );
  }
}

class _EventTile extends StatelessWidget {
  const _EventTile({required this.item});

  final TakvimItem item;

  TakvimEvent get event => item.event;

  /// Kalan gün etiketi: devam ediyor / bugün / N gün.
  static String daysLabel(TakvimItem i) {
    if (i.devam) return 'Devam ediyor';
    if (i.kalanGun == 0) return 'Bugün';
    return '${i.kalanGun} gün';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final days = daysLabel(item);
    final range = event.bitis == null || event.bitis!.isEmpty
        ? event.tarih
        : '${event.tarih} → ${event.bitis}';
    return Semantics(
      container: true,
      label:
          '${event.tamAd}, ${event.sinav}, ${event.tur}. $range'
          '${event.tahmini ? ', tahmini' : ''}'
          '. $days',
      child: ExcludeSemantics(
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 64),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            child: Row(
              children: [
                SizedBox(
                  width: 96,
                  child: Text(
                    range,
                    style: theme.textTheme.labelSmall?.copyWith(
                      fontFamily: 'monospace',
                    ),
                  ),
                ),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        event.tamAd,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      Text(
                        '${event.sinav} · ${event.tur}'
                        '${event.tahmini ? ' · tahmini' : ''}',
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.only(left: 8),
                  child: Text(
                    days,
                    style: theme.textTheme.labelLarge?.copyWith(
                      color: theme.colorScheme.primary,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
