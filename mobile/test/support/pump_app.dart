import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';
import 'package:unisense/data/repositories/bolum_repository.dart';
import 'package:unisense/data/repositories/ozet_repository.dart';
import 'package:unisense/data/repositories/takvim_repository.dart';
import 'package:unisense/routing/app_router.dart';
import 'package:unisense/ui/ads/ads_controller.dart';
import 'package:unisense/ui/ads/consent_screen.dart';
import 'package:unisense/ui/core/app_theme.dart';

import 'ads_fakes.dart';
import 'fakes.dart';

/// Sahte repository'lerle gerçek yönlendiriciyi kurar (ağsız).
class AppHarness {
  AppHarness({
    Behavior bolum = Behavior.content,
    Behavior ozet = Behavior.content,
    Behavior takvim = Behavior.content,
    AdsRig? ads,
  }) : bolum = FakeBolumRepository(bolum),
       ozet = FakeOzetRepository(ozet),
       takvim = FakeTakvimRepository(takvim),
       ads = ads ?? AdsRig(enabled: false);

  final FakeBolumRepository bolum;
  final FakeOzetRepository ozet;
  final FakeTakvimRepository takvim;

  /// Varsayılan: reklam KAPALI (`ADS_ENABLED=false`); testler açık olanı verir.
  final AdsRig ads;
  late GoRouter router;

  /// Sahte saat (yerel): fikstürün alındığı gün.
  DateTime now = DateTime(2026, 12, 15, 12);

  Future<void> pump(
    WidgetTester tester,
    String location, {
    Size size = const Size(411, 900),
  }) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    router = buildRouter(initialLocation: location);
    addTearDown(router.dispose);
    // Reklam açıksa başlangıç okumaları (tercih + uzaktan anahtar) biter.
    if (ads.controller.config.adsEnabled) await tester.runAsync(ads.started);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider<AdsController>.value(value: ads.controller),
          Provider<BolumRepository>.value(value: bolum),
          Provider<OzetRepository>.value(value: ozet),
          Provider<TakvimRepository>.value(value: takvim),
          Provider<DateTime Function()>.value(value: () => now),
        ],
        child: MaterialApp.router(
          theme: buildDarkTheme(),
          routerConfig: router,
          builder: (context, child) => AdsConsentGate(child: child!),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
  }
}
