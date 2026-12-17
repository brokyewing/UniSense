import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import 'config/app_config.dart';
import 'data/repositories/bolum_repository.dart';
import 'data/repositories/ozet_repository.dart';
import 'data/repositories/takvim_repository.dart';
import 'data/repositories/ad_consent_repository.dart';
import 'data/repositories/remote_ads_switch.dart';
import 'data/services/ads_service.dart';
import 'data/services/api_client.dart';
import 'data/services/cache_store.dart';
import 'data/services/google_ads_service.dart';
import 'routing/app_router.dart';
import 'ui/ads/ads_controller.dart';
import 'ui/ads/consent_screen.dart';
import 'ui/core/app_theme.dart';

class UniSenseApp extends StatefulWidget {
  const UniSenseApp({
    super.key,
    required this.config,
    required this.apiClient,
    required this.cacheStore,
    this.bolumRepository,
    this.ozetRepository,
    this.takvimRepository,
    this.adsService,
    this.adConsentRepository,
    this.remoteAdsSwitch,
    this.clock,
  });

  final AppConfig config;
  final ApiClient apiClient;
  final CacheStore cacheStore;

  /// Reklam bağımlılıkları; verilmezse gerçekleri kurulur (testlerde sahte).
  /// `ADS_ENABLED=false` iken hiçbiri SDK'ya ya da ağa dokunmaz.
  final AdsService? adsService;
  final AdConsentRepository? adConsentRepository;
  final RemoteAdsSwitch? remoteAdsSwitch;

  /// Verilmezse `apiClient` + `cacheStore` ile kurulur; testlerde sahte
  /// repository verilir (ağsız akış).
  final BolumRepository? bolumRepository;
  final OzetRepository? ozetRepository;
  final TakvimRepository? takvimRepository;

  /// Şimdiki zaman; verilmezse DateTime.now (testte sahte saat).
  final DateTime Function()? clock;

  @override
  State<UniSenseApp> createState() => _UniSenseAppState();
}

class _UniSenseAppState extends State<UniSenseApp> {
  late final GoRouter _router = buildRouter();
  late final BolumRepository _bolum =
      widget.bolumRepository ??
      BolumRepository(api: widget.apiClient, cache: widget.cacheStore);
  late final OzetRepository _ozet =
      widget.ozetRepository ??
      OzetRepository(api: widget.apiClient, cache: widget.cacheStore);
  late final TakvimRepository _takvim =
      widget.takvimRepository ??
      TakvimRepository(api: widget.apiClient, cache: widget.cacheStore);

  late final AdsController _ads = AdsController(
    config: widget.config,
    service: widget.adsService ?? GoogleAdsService(),
    consentRepository: widget.adConsentRepository ?? AdConsentRepository(),
    remoteSwitch: widget.remoteAdsSwitch ?? RemoteAdsSwitch(),
  );

  @override
  void initState() {
    super.initState();
    unawaited(_ads.start());
  }

  @override
  void dispose() {
    _router.dispose();
    _ads.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<AppConfig>.value(value: widget.config),
        ChangeNotifierProvider<AdsController>.value(value: _ads),
        Provider<ApiClient>.value(value: widget.apiClient),
        Provider<CacheStore>.value(value: widget.cacheStore),
        Provider<BolumRepository>.value(value: _bolum),
        Provider<OzetRepository>.value(value: _ozet),
        Provider<TakvimRepository>.value(value: _takvim),
        Provider<DateTime Function()>.value(
          value: widget.clock ?? DateTime.now,
        ),
      ],
      child: MaterialApp.router(
        title: 'UniSense',
        debugShowCheckedModeBanner: false,
        theme: buildDarkTheme(),
        darkTheme: buildDarkTheme(),
        themeMode: ThemeMode.dark,
        routerConfig: _router,
        // Rıza gerekiyorsa içerikten önce KVKK ekranı (varsayılanda yok).
        builder: (context, child) =>
            AdsConsentGate(child: child ?? const SizedBox.shrink()),
      ),
    );
  }
}
