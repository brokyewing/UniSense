import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/services/ad_unit_ids.dart';
import 'package:unisense/domain/ad_policy.dart';
import 'package:unisense/ui/ads/content_banner.dart';

import '../support/ads_fakes.dart';

Future<void> _settle() async {
  for (var i = 0; i < 5; i++) {
    await Future<void>.delayed(Duration.zero);
  }
}

/// Rıza verilmiş, UMP hazır bir rig + onun üstünde bir banner ViewModel'i.
Future<(AdsRig, ContentBannerViewModel)> _ready({
  String location = '/takvim',
  bool isRelease = false,
  FakeAdsService? service,
  AdConsentStatus? consent = AdConsentStatus.granted,
  RemoteStub? remote,
}) async {
  final rig = await AdsRig(
    service: service,
    consent: consent,
    remote: remote,
  ).started();
  final vm = ContentBannerViewModel(
    ads: rig.controller,
    location: location,
    isRelease: isRelease,
    isAndroid: true,
  );
  return (rig, vm);
}

void main() {
  group('içerik hazır değilken istek yok', () {
    test('contentReady false: createBanner/load yok; true olunca 1 load', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);

      vm.update(contentReady: false, width: 411);
      await _settle();
      expect(rig.service.count('createBanner'), 0);
      expect(rig.service.loads, 0);
      expect(vm.requested, isFalse);

      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.loads, 1);
      expect(vm.requested, isTrue);
    });
  });

  group('ekran örneği başına en çok 1 load', () {
    test('tazeleme/yeniden çizim/dönme yeni istek yapmaz', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);

      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.loads, 1);

      // Tazeleme: içerik hazır → (iskelet değil, ama sinyal oynar) → hazır.
      vm.update(contentReady: false, width: 411);
      vm.update(contentReady: true, width: 411);
      // Ekran dönmesi: genişlik değişir.
      vm.update(contentReady: true, width: 900);
      // Yeniden çizimler.
      for (var i = 0; i < 10; i++) {
        vm.update(contentReady: true, width: 411);
      }
      await _settle();
      expect(rig.service.count('createBanner'), 1);
      expect(rig.service.loads, 1);
    });

    test('eşzamanlı çift güncelleme tek istek açar', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.count('createBanner'), 1);
      expect(rig.service.loads, 1);
    });
  });

  group('kapı koşulları banner için de geçerli', () {
    test('rıza yok / ret: istek yok', () async {
      for (final consent in [null, AdConsentStatus.denied]) {
        final (rig, vm) = await _ready(consent: consent);
        vm.update(contentReady: true, width: 411);
        await _settle();
        expect(rig.service.calls, isEmpty, reason: '$consent');
        vm.dispose();
      }
    });

    test('canRequestAds=false: istek yok', () async {
      final (rig, vm) = await _ready(service: FakeAdsService()..canRequest = false);
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.loads, 0);
      expect(rig.service.count('initialize'), 0);
    });

    test('uzaktan anahtar kapalı: SDK\'ya dokunulmaz', () async {
      final (rig, vm) = await _ready(remote: RemoteStub.off());
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.calls, isEmpty);
    });

    test('izinsiz rota (liste ekranları, ana sayfa): istek yok', () async {
      for (final location in ['/', '/bolum', '/ozetler']) {
        final (rig, vm) = await _ready(location: location);
        vm.update(contentReady: true, width: 411);
        await _settle();
        expect(rig.service.loads, 0, reason: location);
        vm.dispose();
      }
    });

    test('genişlik bilinmiyorsa (0) istek yok', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 0);
      await _settle();
      expect(rig.service.count('createBanner'), 0);
    });
  });

  group('SDK sırası ve istek içeriği', () {
    test('initialize, createBanner\'dan önce ve UMP\'den sonra', () async {
      final (rig, vm) = await _ready(location: '/bolum/tip');
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.calls, [
        'configureRequests',
        'gatherConsent',
        'privacyOptionsRequired',
        'initialize',
        'createBanner',
      ]);
      expect(rig.service.lastContentUrl, 'https://www.unisense.com.tr/bolum/tip');
      expect(rig.service.lastWidth, 411);
    });
  });

  group('test kimliği garantisi', () {
    test('release DIŞINDA gerçek kimlik yapılandırılmış olsa da test kimliği', () async {
      final (rig, vm) = await _ready(isRelease: false);
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.lastAdUnitId, AdUnitIds.androidTestBanner);
      expect(rig.service.lastAdUnitId, isNot(realLookingBannerId));
    });

    test('release\'te yapılandırılmış kimlik kullanılır', () async {
      final (rig, vm) = await _ready(isRelease: true);
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.lastAdUnitId, realLookingBannerId);
    });
  });

  group('yer ayırma (CLS)', () {
    test('boyut bilinince yer ayrılır, yükleme bitmeden', () async {
      final gate = Completer<void>();
      final (rig, vm) = await _ready(
        service: FakeAdsService()
          ..loadGate = gate
          ..bannerHeight = 75,
      );
      addTearDown(vm.dispose);
      expect(vm.reservedHeight, 0);

      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(vm.reservedHeight, 75);
      expect(vm.loaded, isFalse);
      expect(rig.service.loads, 1);

      gate.complete();
      await _settle();
      expect(vm.loaded, isTrue);
      expect(vm.reservedHeight, 75);
    });
  });

  group('yaşam döngüsü', () {
    test('dispose: banner bırakılır', () async {
      final (rig, vm) = await _ready();
      vm.update(contentReady: true, width: 411);
      await _settle();
      final handle = rig.service.handles.single;
      expect(handle.disposes, 0);
      vm.dispose();
      expect(handle.disposes, 1);
    });

    test('dispose, yarıda kalan istekte banner\'ı bırakır ve load etmez', () async {
      final (rig, vm) = await _ready();
      vm.update(contentReady: true, width: 411);
      vm.dispose();
      await _settle();
      expect(rig.service.loads, 0);
      for (final h in rig.service.handles) {
        expect(h.disposes, 1);
      }
    });

    test('rıza geri alınır: banner kalkar, yeniden istek YOK', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      final handle = rig.service.handles.single;
      expect(vm.loaded, isTrue);

      await rig.controller.deny();
      await _settle();
      expect(handle.disposes, 1);
      expect(vm.handle, isNull);
      expect(vm.loaded, isFalse);
      expect(vm.reservedHeight, 0);

      // Aynı ekran örneğinde yeniden izin verilse de tekrar istenmez.
      await rig.controller.grant();
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.count('createBanner'), 1);
      expect(rig.service.loads, 1);
      expect(vm.handle, isNull);
    });

    test('UMP sonradan canRequestAds=false derse banner bırakılır', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      final handle = rig.service.handles.single;

      rig.service.canRequest = false;
      await rig.controller.showPrivacyOptions(); // UMP yeniden değerlendirir
      await _settle();
      expect(handle.disposes, 1);
      expect(vm.handle, isNull);
      expect(rig.service.loads, 1);
    });

    test('uzaktan anahtar canlı kapanınca banner bırakılır, yeniden istek YOK', () async {
      final remote = RemoteStub.gated(seed: true, result: false);
      final (rig, vm) = await _ready(remote: remote);
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      final handle = rig.service.handles.single;
      expect(vm.loaded, isTrue);
      expect(handle.disposes, 0);
      expect(rig.controller.active, isTrue);

      remote.release(); // taze yanıt: {"ads": false} → oturum ortasında kapanır
      await _settle();
      expect(rig.controller.active, isFalse);
      expect(rig.controller.remoteEnabled, isFalse);
      expect(handle.disposes, 1);
      expect(vm.handle, isNull);
      expect(vm.loaded, isFalse);
      expect(vm.reservedHeight, 0);

      // Aynı ekran örneğinde yeniden istek açılmaz.
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(rig.service.count('createBanner'), 1);
      expect(rig.service.loads, 1);
      expect(vm.handle, isNull);
    });

    test('rıza istek sürerken geri alınırsa load edilmez', () async {
      final (rig, vm) = await _ready();
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await rig.controller.deny(); // createBanner bitmeden
      await _settle();
      expect(rig.service.loads, 0);
    });

    test('boyut alınamazsa (null) sessizce reklamsız; yeniden denenmez', () async {
      final (rig, vm) = await _ready(service: FakeAdsService()..noSize = true);
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(vm.handle, isNull);
      expect(rig.service.count('createBanner'), 1);
      expect(rig.service.loads, 0);
    });

    test('load hatası: banner bırakılır, yeniden denenmez, çökmez', () async {
      final (rig, vm) = await _ready(
        service: FakeAdsService()..loadError = StateError('ağ'),
      );
      addTearDown(vm.dispose);
      vm.update(contentReady: true, width: 411);
      await _settle();
      vm.update(contentReady: true, width: 411);
      await _settle();
      expect(vm.handle, isNull);
      expect(rig.service.loads, 1);
    });
  });
}
