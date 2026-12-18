import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/config/app_config.dart';
import 'package:unisense/domain/ad_policy.dart';

import '../support/ads_fakes.dart';

Future<void> _settle() async {
  for (var i = 0; i < 5; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

void main() {
  group('rıza sırası: KVKK yokken SDK/UMP hiç çağrılmaz', () {
    test('ADS_ENABLED=false: 0 çağrı, ağ yok, rıza istemi yok', () async {
      final rig = await AdsRig(enabled: false).started();
      expect(rig.service.calls, isEmpty);
      expect(rig.remote.requests, 0, reason: 'uzaktan anahtar bile okunmaz');
      expect(rig.controller.ready, isTrue);
      expect(rig.controller.active, isFalse);
      expect(rig.controller.needsConsentPrompt, isFalse);
    });

    test('uzaktan anahtar kapalı: 0 çağrı, rıza istemi yok', () async {
      final rig = await AdsRig(remote: RemoteStub.off()).started();
      expect(rig.service.calls, isEmpty);
      expect(rig.controller.active, isFalse);
      expect(rig.controller.needsConsentPrompt, isFalse);
    });

    test('uzaktan anahtar okunamadı (hata/ağ) ve önbellek yok: kapalı', () async {
      for (final remote in [RemoteStub.error(), RemoteStub.network()]) {
        final rig = await AdsRig(remote: remote).started();
        expect(rig.service.calls, isEmpty);
        expect(rig.controller.active, isFalse);
        expect(rig.controller.needsConsentPrompt, isFalse);
      }
    });

    test('açık + karar yok: rıza istemi var, yine de 0 çağrı', () async {
      final rig = await AdsRig().started();
      expect(rig.controller.needsConsentPrompt, isTrue);
      expect(rig.controller.consent, isNull);
      expect(rig.service.calls, isEmpty);
    });

    test('kayıtlı ret: istem yok, 0 çağrı', () async {
      final rig = await AdsRig(consent: AdConsentStatus.denied).started();
      expect(rig.controller.needsConsentPrompt, isFalse);
      expect(rig.service.calls, isEmpty);
    });

    test('reddet: kayıt yazılır, 0 çağrı', () async {
      final rig = await AdsRig().started();
      await rig.controller.deny();
      expect(rig.controller.consent, AdConsentStatus.denied);
      expect(await rig.consents.read(), AdConsentStatus.denied);
      expect(rig.service.calls, isEmpty);
      expect(rig.controller.needsConsentPrompt, isFalse);
    });
  });

  group('uzaktan anahtar: açılış ve geliştirme geçersiz kılması', () {
    test('ağ takılsa da açılış önbellekle HEMEN hazır (3 sn beklemez)', () async {
      final rig = AdsRig(remote: RemoteStub.hang(seed: true));
      final sw = Stopwatch()..start();
      await rig.controller.start();
      expect(sw.elapsedMilliseconds, lessThan(1000));
      expect(rig.controller.ready, isTrue);
      expect(rig.controller.active, isTrue);
      expect(rig.controller.needsConsentPrompt, isTrue);
    });

    test('hiç değer yok: kapalı başlar; taze "açık" yalnız önbelleğe yazılır', () async {
      final rig = await AdsRig(remote: RemoteStub.on(seed: null)).started();
      expect(rig.controller.active, isFalse, reason: 'oturum ortasında istem çıkmaz');
      expect(rig.controller.needsConsentPrompt, isFalse);
      final next = await AdsRig(remote: RemoteStub.on(seed: true)).started();
      expect(next.controller.active, isTrue, reason: 'sonraki açılışta önbellekten');
    });

    test('önbellekte açık, taze kapalı: canlı kapanır', () async {
      final rig = await AdsRig(remote: RemoteStub.off(seed: true)).started();
      expect(rig.controller.active, isFalse);
      expect(rig.controller.needsConsentPrompt, isFalse);
    });

    AppConfig cfg(String? o) => AppConfig.fromValues(
      adsEnabled: 'true',
      admobBannerAndroid: realLookingBannerId,
      adsRemoteOverride: o,
    );

    test('geliştirmede on: uzaktan dosya kapalı/okunamaz olsa da açık, ağ yok', () async {
      final rig = await AdsRig(
        config: cfg('on'),
        remote: RemoteStub.body('<html>SPA</html>', seed: null),
      ).started();
      expect(rig.controller.active, isTrue);
      expect(rig.controller.needsConsentPrompt, isTrue);
      expect(rig.remote.requests, 0);
    });

    test('geliştirmede off: uzaktan açık olsa da kapalı', () async {
      final rig = await AdsRig(config: cfg('off')).started();
      expect(rig.controller.active, isFalse);
    });

    test('RELEASE\'te geçersiz kılma YOK SAYILIR (on → yine uzaktan anahtar)', () async {
      final rig = await AdsRig(
        config: cfg('on'),
        isRelease: true,
        remote: RemoteStub.body('<html>SPA</html>', seed: null),
      ).started();
      expect(rig.controller.active, isFalse);
      expect(rig.controller.needsConsentPrompt, isFalse);
      expect(rig.remote.requests, 1, reason: 'release uzaktan dosyayı okur');
    });

    test('AppConfig: yalnız on/off geçerli; release\'te null', () {
      expect(cfg('on').adsRemoteOverride, isTrue);
      expect(cfg('off').adsRemoteOverride, isFalse);
      for (final v in [null, '', 'ON', 'true', 'evet']) {
        expect(cfg(v).adsRemoteOverride, isNull, reason: '$v');
      }
      expect(cfg('on').effectiveRemoteOverride(isRelease: false), isTrue);
      expect(cfg('on').effectiveRemoteOverride(isRelease: true), isNull);
      expect(cfg('off').effectiveRemoteOverride(isRelease: true), isNull);
      expect(AppConfig.fromEnvironment().adsRemoteOverride, isNull);
    });
  });

  group('rıza verilince sıra', () {
    test('izin ver: configureRequests → gatherConsent; initialize YOK', () async {
      final rig = await AdsRig().started();
      await rig.controller.grant();
      expect(rig.controller.consent, AdConsentStatus.granted);
      expect(await rig.consents.read(), AdConsentStatus.granted);
      expect(rig.service.calls, [
        'configureRequests',
        'gatherConsent',
        'privacyOptionsRequired',
      ]);
      expect(rig.service.count('initialize'), 0);
      expect(rig.controller.canRequestAds, isTrue);
    });

    test('önceden verilmiş rıza: açılışta aynı sıra', () async {
      final rig = await AdsRig(consent: AdConsentStatus.granted).started();
      expect(rig.service.calls.take(2), ['configureRequests', 'gatherConsent']);
      expect(rig.service.calls.indexOf('configureRequests'),
          lessThan(rig.service.calls.indexOf('gatherConsent')));
      expect(rig.controller.needsConsentPrompt, isFalse);
    });

    test('UMP canRequestAds=false: reklam istenemez', () async {
      final rig = await AdsRig(service: FakeAdsService()..canRequest = false)
          .started();
      await rig.controller.grant();
      expect(rig.controller.canRequestAds, isFalse);
    });

    test('hazırlık sırasında uzaktan kapanırsa UMP adımları çalışmaz', () async {
      final gate = Completer<void>();
      final remote = RemoteStub.gated(seed: true, result: false);
      final rig = AdsRig(
        remote: remote,
        service: FakeAdsService()..configureGate = gate,
      );
      await rig.controller.start(); // tazeleme kapıda asılı kalır
      expect(rig.controller.active, isTrue);

      final granting = rig.controller.grant(); // configureRequests kapıda bekliyor
      await _settle();
      expect(rig.service.calls, ['configureRequests']);

      remote.release(); // {"ads": false} → canlı kapanır
      await _settle();
      expect(rig.controller.active, isFalse);

      gate.complete();
      await granting;
      expect(rig.service.calls, ['configureRequests']);
      expect(rig.controller.canRequestAds, isFalse);
      expect(rig.controller.active, isFalse);
    });

    test('gatherConsent sürerken uzaktan kapanırsa canRequestAds false, son adım yok', () async {
      final remote = RemoteStub.gated(seed: true, result: false);
      final rig = AdsRig(remote: remote);
      await rig.controller.start(); // tazeleme kapıda asılı kalır
      expect(rig.controller.active, isTrue);
      await rig.controller.grant(); // ilk hazırlık: canRequestAds true
      expect(rig.controller.canRequestAds, isTrue);

      final gate = Completer<void>();
      rig.service.gatherGate = gate;
      final granting = rig.controller.grant(); // gatherConsent kapıda bekliyor
      await _settle();
      expect(rig.service.count('gatherConsent'), 2);

      remote.release(); // {"ads": false} → canlı kapanır
      await _settle();
      expect(rig.controller.active, isFalse);

      gate.complete(); // gatherConsent true döner ama reklam kapandı
      await granting;
      expect(rig.service.calls, [
        'configureRequests',
        'gatherConsent',
        'privacyOptionsRequired',
        'configureRequests',
        'gatherConsent',
      ]);
      expect(rig.controller.canRequestAds, isFalse, reason: 'eski true kalmamalı');
    });

    test('UMP/SDK hatası güvenli tarafa düşer (reklam yok), çökmez', () async {
      final rig = await AdsRig(
        service: FakeAdsService()..gatherError = StateError('ump'),
      ).started();
      await rig.controller.grant();
      expect(rig.controller.canRequestAds, isFalse);
    });

    test('initialize tek sefer (eşzamanlı çağrılar birleşir)', () async {
      final rig = await AdsRig(consent: AdConsentStatus.granted).started();
      await Future.wait([
        rig.controller.ensureInitialized(),
        rig.controller.ensureInitialized(),
      ]);
      await rig.controller.ensureInitialized();
      expect(rig.service.count('initialize'), 1);
    });

    test('rıza geri alınınca (deny) kayıt reddedildi olur', () async {
      final rig = await AdsRig(consent: AdConsentStatus.granted).started();
      await rig.controller.deny();
      expect(rig.controller.consent, AdConsentStatus.denied);
      expect(await rig.consents.read(), AdConsentStatus.denied);
    });

    test('gizlilik seçenekleri: yalnız rıza varken UMP formu açılır', () async {
      final rig = await AdsRig(
        service: FakeAdsService()..privacyRequired = true,
      ).started();
      await rig.controller.showPrivacyOptions();
      expect(rig.service.calls, isEmpty);

      await rig.controller.grant();
      expect(rig.controller.privacyOptionsRequired, isTrue);
      await rig.controller.showPrivacyOptions();
      expect(rig.service.count('showPrivacyOptions'), 1);
    });
  });
}
