import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:integration_test/integration_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unisense/app.dart';
import 'package:unisense/config/app_config.dart';
import 'package:unisense/data/models/takvim.dart';
import 'package:unisense/data/repositories/ad_consent_repository.dart';
import 'package:unisense/data/repositories/remote_ads_switch.dart';
import 'package:unisense/data/repositories/takvim_repository.dart';
import 'package:unisense/data/services/ads_service.dart';
import 'package:unisense/data/services/api_client.dart';
import 'package:unisense/data/services/cache_store.dart';

// Ağsız ve SDK'sız: sahte AdsService ile KVKK rıza akışı.
//   ret   → 0 SDK çağrısı, 0 load
//   kabul → 1 load (ekran başına tek istek)
// Gerçek reklam (test birimi) görünümü yöneticinin emülatör adımındadır
// (`config/dev-ads.json` ile elle çalıştırma).

ApiClient _api() => ApiClient(baseUrl: 'http://127.0.0.1:9');
CacheStore _cache() =>
    CacheStore(directoryProvider: () async => Directory.systemTemp);

class _Takvim extends TakvimRepository {
  _Takvim() : super(api: _api(), cache: _cache());

  @override
  Stream<TakvimData> watch() => Stream.value(
    const TakvimData(
      yaklasan: [
        TakvimEvent(
          id: 'yks',
          sinav: 'YKS',
          tamAd: 'Yükseköğretim Kurumları Sınavı',
          tur: 'sinav',
          tarih: '2027-06-19',
          bitis: '2027-06-20',
          kalanGun: 186,
        ),
      ],
    ),
  );
}

class _Banner implements AdBannerHandle {
  _Banner(this.service, this.onLoaded);

  final _Ads service;
  final VoidCallback onLoaded;

  @override
  final int width = 411;
  @override
  final int height = 60;

  @override
  Future<void> load() async {
    service.loads++;
    onLoaded();
  }

  @override
  Widget build(BuildContext context) =>
      const SizedBox(key: ValueKey('sahte-reklam'), width: 320, height: 50);

  @override
  void dispose() {}
}

class _Ads implements AdsService {
  final calls = <String>[];
  int loads = 0;

  @override
  Future<void> configureRequests() async => calls.add('configureRequests');

  @override
  Future<bool> gatherConsent() async {
    calls.add('gatherConsent');
    return true;
  }

  @override
  Future<bool> privacyOptionsRequired() async => false;

  @override
  Future<void> showPrivacyOptions() async {}

  @override
  Future<void> initialize() async => calls.add('initialize');

  @override
  Future<AdBannerHandle?> createBanner({
    required String adUnitId,
    required int width,
    required String contentUrl,
    required VoidCallback onLoaded,
    required VoidCallback onFailed,
  }) async {
    calls.add('createBanner');
    return _Banner(this, onLoaded);
  }
}

Future<_Ads> _launch(WidgetTester tester) async {
  // Her test kendi başlangıç durumunu kurar: rıza kaydı YOK; uzaktan anahtarın
  // son bilinen değeri "açık" (açılış önbellekten başlar, ağ taze değeri arkada getirir).
  SharedPreferences.setMockInitialValues({RemoteAdsSwitch.cacheKey: true});
  final ads = _Ads();
  await tester.pumpWidget(
    UniSenseApp(
      config: AppConfig.fromValues(adsEnabled: 'true'),
      apiClient: _api(),
      cacheStore: _cache(),
      takvimRepository: _Takvim(),
      adsService: ads,
      adConsentRepository: AdConsentRepository(),
      remoteAdsSwitch: RemoteAdsSwitch(
        client: MockClient((_) async => http.Response('{"ads": true}', 200)),
      ),
      clock: () => DateTime(2026, 12, 15, 12),
    ),
  );
  await tester.pumpAndSettle();
  return ads;
}

Future<void> _openCalendar(WidgetTester tester) async {
  await tester.tap(
    find.descendant(
      of: find.byType(NavigationBar),
      matching: find.text('Takvim'),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('rıza ekranı: reddet → 0 SDK çağrısı, 0 load', (tester) async {
    final ads = await _launch(tester);
    expect(find.text('Reklam tercihin'), findsOneWidget);
    expect(ads.calls, isEmpty, reason: 'KVKK rızası yokken SDK yok');

    await tester.tap(find.text('Reddet'));
    await tester.pumpAndSettle();
    expect(find.text('Reklam tercihin'), findsNothing);

    await _openCalendar(tester);
    expect(find.text('Sınav Takvimi'), findsOneWidget);
    expect(find.byKey(const ValueKey('sahte-reklam')), findsNothing);
    expect(ads.calls, isEmpty);
    expect(ads.loads, 0);
  });

  testWidgets('rıza ekranı: kabul → /takvim\'de 1 load', (tester) async {
    final ads = await _launch(tester);
    expect(ads.calls, isEmpty);

    await tester.tap(find.text('İzin ver'));
    await tester.pumpAndSettle();
    await _openCalendar(tester);

    expect(find.byKey(const ValueKey('sahte-reklam')), findsOneWidget);
    expect(ads.loads, 1);
    expect(ads.calls, [
      'configureRequests',
      'gatherConsent',
      'initialize',
      'createBanner',
    ]);

    // Başka sekmeye gidip dönmek yeni istek açmaz.
    await tester.tap(
      find.descendant(
        of: find.byType(NavigationBar),
        matching: find.text('Özetler'),
      ),
    );
    await tester.pumpAndSettle();
    await _openCalendar(tester);
    expect(ads.loads, 1);
  });
}
