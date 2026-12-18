import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:provider/provider.dart';
import 'package:unisense/domain/ad_policy.dart';
import 'package:unisense/ui/ads/ads_controller.dart';
import 'package:unisense/ui/ads/consent_screen.dart';
import 'package:unisense/ui/core/content_states.dart';

import '../support/ads_fakes.dart';
import '../support/fakes.dart';
import '../support/pump_app.dart';

final _ad = find.byKey(const ValueKey('fake-ad'));
final _prompt = find.text('Reklam tercihin');
final _menu = find.byTooltip('Menü');

/// Eşzamansız işler (tercih yazımı, UMP/SDK sahteleri) bitsin, kareler çizilsin.
Future<void> _settle(WidgetTester tester) async {
  // Her tur bir mikro-görev halkası + bir kare ilerletir (menü animasyonları dahil).
  for (var i = 0; i < 8; i++) {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 2)),
    );
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await tester.tap(finder);
  await _settle(tester);
}

void main() {
  group('reklam kapalı (varsayılan)', () {
    testWidgets('rıza ekranı, menü ve banner yok; SDK\'ya dokunulmaz', (
      tester,
    ) async {
      final app = AppHarness();
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_prompt, findsNothing);
      expect(_menu, findsNothing);
      expect(_ad, findsNothing);
      expect(find.byType(Divider), findsNothing);
      expect(find.text('Sınav Takvimi'), findsOneWidget);
      expect(app.ads.service.calls, isEmpty);
    });

    testWidgets('uzaktan anahtar kapalıyken de aynı', (tester) async {
      final app = AppHarness(ads: AdsRig(remote: RemoteStub.off()));
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_prompt, findsNothing);
      expect(_menu, findsNothing);
      expect(_ad, findsNothing);
      expect(app.ads.service.calls, isEmpty);
    });
  });

  group('KVKK rıza ekranı', () {
    testWidgets('ilk içerik ekranından ÖNCE gösterilir; içerik yüklenmez', (
      tester,
    ) async {
      final app = AppHarness(ads: AdsRig());
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_prompt, findsOneWidget);
      expect(find.byType(NavigationBar), findsNothing);
      expect(find.text('Sınav Takvimi'), findsNothing);
      expect(app.takvim.calls, 0);
      expect(app.ads.service.calls, isEmpty);
    });

    testWidgets('"İzin ver" ve "Reddet" eşit ağırlıkta', (tester) async {
      final app = AppHarness(ads: AdsRig());
      await app.pump(tester, '/takvim');
      final deny = find.widgetWithText(FilledButton, 'Reddet');
      final allow = find.widgetWithText(FilledButton, 'İzin ver');
      expect(deny, findsOneWidget);
      expect(allow, findsOneWidget);
      expect(tester.getSize(deny), tester.getSize(allow));
      expect(tester.getSize(deny).height, greaterThanOrEqualTo(48));
      // Aynı düğme türü ve biçimi: biri öne çıkarılmaz.
      expect(
        tester.widget<FilledButton>(deny).style?.minimumSize?.resolve({}),
        tester.widget<FilledButton>(allow).style?.minimumSize?.resolve({}),
      );
    });

    testWidgets('metin: kişiselleştirilmemiş, Google, cihaz verisi, değiştirilebilir', (
      tester,
    ) async {
      final app = AppHarness(ads: AdsRig());
      await app.pump(tester, '/takvim');
      final text = tester
          .widgetList<Text>(find.byType(Text))
          .map((t) => t.data ?? '')
          .join(' ');
      expect(text, contains('kişiselleştirilmemiştir'));
      expect(text, contains('Google'));
      expect(text, contains('cihaz verileri'));
      expect(text, contains('istediğin zaman'));
    });

    testWidgets('Reddet: içerik açılır, 0 SDK çağrısı, 0 load', (tester) async {
      final app = AppHarness(ads: AdsRig());
      await app.pump(tester, '/takvim');
      await _tap(tester, find.text('Reddet'));
      expect(_prompt, findsNothing);
      expect(find.text('Sınav Takvimi'), findsOneWidget);
      expect(_ad, findsNothing);
      expect(app.ads.service.calls, isEmpty);
      expect(app.ads.service.loads, 0);
      expect(await tester.runAsync(app.ads.consents.read),
          AdConsentStatus.denied);
    });

    testWidgets('İzin ver: /takvim\'de 1 load ve banner görünür', (tester) async {
      final app = AppHarness(ads: AdsRig());
      await app.pump(tester, '/takvim');
      await _tap(tester, find.text('İzin ver'));
      expect(_prompt, findsNothing);
      expect(find.text('Sınav Takvimi'), findsOneWidget);
      expect(_ad, findsOneWidget);
      expect(app.ads.service.loads, 1);
      expect(
        app.ads.service.calls,
        containsAllInOrder([
          'configureRequests',
          'gatherConsent',
          'initialize',
          'createBanner',
        ]),
      );
      expect(await tester.runAsync(app.ads.consents.read),
          AdConsentStatus.granted);
    });

    testWidgets('verilmiş karar sonrası bir daha sorulmaz', (tester) async {
      final app = AppHarness(
        ads: AdsRig(consent: AdConsentStatus.denied),
      );
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_prompt, findsNothing);
      expect(find.text('Sınav Takvimi'), findsOneWidget);
    });
  });

  group('banner: rota ve içerik kapıları (rıza verilmiş)', () {
    AppHarness granted({Behavior takvim = Behavior.content}) => AppHarness(
      takvim: takvim,
      ads: AdsRig(consent: AdConsentStatus.granted),
    );

    testWidgets('/takvim: içerik hazır olunca banner', (tester) async {
      final app = granted();
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_ad, findsOneWidget);
      expect(app.ads.service.loads, 1);
      expect(app.ads.service.lastContentUrl,
          'https://www.unisense.com.tr/takvim');
    });

    testWidgets('içerik yüklenirken / hata / boş: istek yok', (tester) async {
      for (final b in [Behavior.loading, Behavior.network, Behavior.server]) {
        final app = granted(takvim: b);
        await app.pump(tester, '/takvim');
        await _settle(tester);
        expect(_ad, findsNothing, reason: '$b');
        expect(app.ads.service.loads, 0, reason: '$b');
        expect(app.ads.service.count('createBanner'), 0, reason: '$b');
        await tester.pumpWidget(const SizedBox()); // sonraki tur sıfırdan
      }
    });

    testWidgets('/bolum/:slug ve /ozet/:slug reklamlı; listeler reklamsız', (
      tester,
    ) async {
      for (final (path, ad) in [
        ('/bolum/tip', true),
        ('/ozet/uslu-sayilar', true),
        ('/bolum', false),
        ('/ozetler', false),
        ('/', false),
      ]) {
        final app = granted();
        await app.pump(tester, path);
        await _settle(tester);
        expect(_ad, ad ? findsOneWidget : findsNothing, reason: path);
        expect(app.ads.service.loads, ad ? 1 : 0, reason: path);
        if (ad) {
          expect(app.ads.service.lastContentUrl,
              'https://www.unisense.com.tr$path');
        }
        await tester.pumpWidget(const SizedBox()); // sonraki tur sıfırdan
      }
    });

    testWidgets('bulunamadı (404) ekranında reklam yok', (tester) async {
      final app = AppHarness(
        bolum: Behavior.notFound,
        ads: AdsRig(consent: AdConsentStatus.granted),
      );
      await app.pump(tester, '/bolum/yok');
      await _settle(tester);
      expect(find.byType(NotFoundState), findsOneWidget);
      expect(_ad, findsNothing);
      expect(app.ads.service.loads, 0);
    });

    testWidgets('ön plana dönüş tazelemesi yeni istek yapmaz', (tester) async {
      final app = granted();
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(app.ads.service.loads, 1);
      for (var i = 0; i < 3; i++) {
        tester.binding.handleAppLifecycleStateChanged(
          AppLifecycleState.resumed,
        );
        await _settle(tester);
      }
      expect(app.takvim.calls, 4, reason: 'her dönüşte tazelendi');
      expect(app.ads.service.loads, 1);
      expect(app.ads.service.count('createBanner'), 1);
      expect(_ad, findsOneWidget);
    });

    testWidgets('ekran kapanınca banner bırakılır', (tester) async {
      final app = granted();
      await app.pump(tester, '/takvim');
      await _settle(tester);
      final handle = app.ads.service.handles.single;
      expect(handle.disposes, 0);
      await tester.pumpWidget(const SizedBox()); // ağaç söküldü: dispose
      expect(handle.disposes, 1);
    });

    testWidgets('banner ile NavigationBar arasında ≥ 8 dp boşluk + Divider', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      final app = granted();
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_ad, findsOneWidget);
      expect(find.bySemanticsLabel('Reklam'), findsOneWidget);

      final ad = tester.getRect(_ad);
      final nav = tester.getRect(find.byType(NavigationBar));
      // Sahte reklam 320 × 50, kutu 411 × 60 ve ortalanmış: kutu alt kenarı
      // `ad.bottom` değil, kutunun kendi yüksekliğinden hesaplanır (ölçülen ≈11 dp).
      final boxBottom = ad.center.dy + app.ads.service.bannerHeight / 2;
      expect(nav.top - boxBottom, greaterThanOrEqualTo(8));

      final divider = find.byType(Divider);
      expect(divider, findsOneWidget);
      final line = tester.getRect(divider);
      expect(line.top, greaterThanOrEqualTo(boxBottom));
      expect(line.bottom, lessThanOrEqualTo(nav.top));
      semantics.dispose();
    });

    testWidgets('banner yüklenmeden önce yer ayrılır ama Divider yok', (
      tester,
    ) async {
      final gate = Completer<void>();
      final app = AppHarness(
        ads: AdsRig(
          consent: AdConsentStatus.granted,
          service: FakeAdsService()..loadGate = gate,
        ),
      );
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_ad, findsNothing);
      expect(find.byType(Divider), findsNothing);
      expect(app.ads.service.loads, 1);

      gate.complete();
      await _settle(tester);
      expect(_ad, findsOneWidget);
      expect(find.byType(Divider), findsOneWidget);
    });

    testWidgets('uzaktan anahtar canlı kapanınca banner ve Divider kalkar', (
      tester,
    ) async {
      final remote = RemoteStub.gated(seed: true, result: false);
      final app = AppHarness(
        ads: AdsRig(consent: AdConsentStatus.granted, remote: remote),
      );
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_ad, findsOneWidget);
      expect(find.byType(Divider), findsOneWidget);
      final handle = app.ads.service.handles.single;
      expect(handle.disposes, 0);
      expect(app.ads.controller.active, isTrue);

      remote.release(); // taze yanıt: {"ads": false}
      await _settle(tester);

      expect(app.ads.controller.active, isFalse);
      expect(app.ads.controller.remoteEnabled, isFalse);
      expect(_ad, findsNothing);
      expect(find.byType(Divider), findsNothing);
      expect(handle.disposes, 1);
      expect(app.ads.service.loads, 1);
      expect(app.ads.service.count('createBanner'), 1);
    });
  });

  group('Semantics etiketleri', () {
    testWidgets('rıza kapısı: başlangıç okumaları bitmeden "Yükleniyor"', (
      tester,
    ) async {
      final semantics = tester.ensureSemantics();
      final rig = AdsRig(); // started() çağrılmadı: ready == false
      expect(rig.controller.ready, isFalse);
      await tester.pumpWidget(
        ChangeNotifierProvider<AdsController>.value(
          value: rig.controller,
          child: const MaterialApp(
            home: AdsConsentGate(child: SizedBox.shrink()),
          ),
        ),
      );
      expect(find.byType(CircularProgressIndicator), findsOneWidget);
      expect(find.bySemanticsLabel('Yükleniyor'), findsOneWidget);
      semantics.dispose();
    });
  });

  group('menü: "Gizlilik ve reklam tercihleri"', () {
    testWidgets('rıza geri alınır: banner kalkar, yeniden istek yok', (
      tester,
    ) async {
      final app = AppHarness(
        ads: AdsRig(consent: AdConsentStatus.granted),
      );
      await app.pump(tester, '/takvim');
      await _settle(tester);
      expect(_ad, findsOneWidget);
      final handle = app.ads.service.handles.single;

      await _tap(tester, _menu);
      await _tap(tester, find.text('Gizlilik ve reklam tercihleri').last);
      expect(find.text('Şu an: reklam izni verilmiş.'), findsOneWidget);
      await _tap(tester, find.text('Reddet'));

      expect(_ad, findsNothing);
      expect(handle.disposes, 1);
      expect(app.ads.controller.consent, AdConsentStatus.denied);

      // Yeniden izin: aynı ekran örneğinde yine istek yok.
      await _tap(tester, _menu);
      await _tap(tester, find.text('Gizlilik ve reklam tercihleri').last);
      expect(find.text('Şu an: reklam izni verilmemiş.'), findsOneWidget);
      await _tap(tester, find.text('İzin ver'));
      expect(_ad, findsNothing);
      expect(app.ads.service.loads, 1);
      expect(app.ads.service.count('createBanner'), 1);
    });

    testWidgets('Google gizlilik seçenekleri: yalnız UMP gerektiriyorsa', (
      tester,
    ) async {
      final without = AppHarness(
        ads: AdsRig(consent: AdConsentStatus.granted),
      );
      await without.pump(tester, '/takvim');
      await _settle(tester);
      await _tap(tester, _menu);
      expect(find.text('Google gizlilik seçenekleri'), findsNothing);
      await tester.pumpWidget(const SizedBox());

      final required = AppHarness(
        ads: AdsRig(
          consent: AdConsentStatus.granted,
          service: FakeAdsService()..privacyRequired = true,
        ),
      );
      await required.pump(tester, '/takvim');
      await _settle(tester);
      await _tap(tester, _menu);
      await _tap(tester, find.text('Google gizlilik seçenekleri'));
      expect(required.ads.service.count('showPrivacyOptions'), 1);
    });
  });
}
