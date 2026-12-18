import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unisense/config/app_config.dart';
import 'package:unisense/data/repositories/ad_consent_repository.dart';
import 'package:unisense/data/repositories/remote_ads_switch.dart';
import 'package:unisense/data/services/ads_service.dart';
import 'package:unisense/domain/ad_policy.dart';
import 'package:unisense/ui/ads/ads_controller.dart';

/// Sahte banner: `load()` sayar, `dispose()` kaydeder. SDK yok, ağ yok.
class FakeBannerHandle implements AdBannerHandle {
  FakeBannerHandle({
    this.width = 411,
    this.height = 60,
    required this.onLoaded,
    required this.onFailed,
    this.loadGate,
    this.loadError,
  });

  @override
  final int width;
  @override
  final int height;
  final VoidCallback onLoaded;
  final VoidCallback onFailed;

  /// Verilirse `load()` bu tamamlanana dek bekler (boyut-biliniyor-ama-yüklenmedi anı).
  final Completer<void>? loadGate;

  /// Verilirse `load()` bunu fırlatır.
  final Object? loadError;

  int loads = 0;
  int disposes = 0;

  @override
  Future<void> load() async {
    loads++;
    final error = loadError;
    if (error != null) throw error;
    final gate = loadGate;
    if (gate != null) await gate.future;
    onLoaded();
  }

  @override
  Widget build(BuildContext context) =>
      const SizedBox(key: ValueKey('fake-ad'), width: 320, height: 50);

  @override
  void dispose() => disposes++;
}

/// Her çağrıyı sırayla kaydeden sahte [AdsService].
class FakeAdsService implements AdsService {
  /// Çağrı günlüğü: `configureRequests`, `gatherConsent`, `initialize`, ...
  final calls = <String>[];
  final handles = <FakeBannerHandle>[];

  bool canRequest = true;
  bool privacyRequired = false;
  Object? gatherError;

  /// `createBanner` `null` döndürsün (boyut alınamadı).
  bool noSize = false;
  Completer<void>? loadGate;
  Object? loadError;
  int bannerHeight = 60;

  /// Verilirse `configureRequests` bu kapı açılana dek bekler (hazırlık ortası anı).
  Completer<void>? configureGate;

  /// Verilirse `gatherConsent` bu kapı açılana dek bekler (ikinci adım ortası).
  Completer<void>? gatherGate;

  String? lastAdUnitId;
  String? lastContentUrl;
  int? lastWidth;

  int count(String name) => calls.where((c) => c == name).length;

  int get loads => handles.fold(0, (sum, h) => sum + h.loads);

  @override
  Future<void> configureRequests() async {
    calls.add('configureRequests');
    final gate = configureGate;
    if (gate != null) await gate.future;
  }

  @override
  Future<bool> gatherConsent() async {
    calls.add('gatherConsent');
    final gate = gatherGate;
    if (gate != null) await gate.future;
    final error = gatherError;
    if (error != null) throw error;
    return canRequest;
  }

  @override
  Future<bool> privacyOptionsRequired() async {
    calls.add('privacyOptionsRequired');
    return privacyRequired;
  }

  @override
  Future<void> showPrivacyOptions() async => calls.add('showPrivacyOptions');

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
    lastAdUnitId = adUnitId;
    lastContentUrl = contentUrl;
    lastWidth = width;
    if (noSize) return null;
    final handle = FakeBannerHandle(
      width: width,
      height: bannerHeight,
      onLoaded: onLoaded,
      onFailed: onFailed,
      loadGate: loadGate,
      loadError: loadError,
    );
    handles.add(handle);
    return handle;
  }
}

const realLookingBannerId = 'ca-app-pub-1234567890123456/1234567890';

/// Reklam yapılandırması açık; gerçek-görünümlü Android birimi verilmiş.
AppConfig adsConfig({bool enabled = true}) => AppConfig.fromValues(
  adsEnabled: enabled ? 'true' : 'false',
  admobBannerAndroid: realLookingBannerId,
);

/// Uzaktan anahtar yanıtı: `ads: true/false`, `status`, ya da ağ hatası.
class RemoteStub {
  /// `seed`: önceki oturumdan kalan son bilinen değer (önbellek); null = hiç yok.
  RemoteStub.on({this.seed = true})
    : body = '{"ads": true}', status = 200, fail = false;
  RemoteStub.off({this.seed = false})
    : body = '{"ads": false}', status = 200, fail = false;
  RemoteStub.error({this.seed}) : body = '', status = 500, fail = false;
  RemoteStub.network({this.seed}) : body = '', status = 200, fail = true;
  RemoteStub.body(this.body, {this.seed}) : status = 200, fail = false;

  /// Yanıt hiç gelmez (ağ takıldı).
  RemoteStub.hang({this.seed})
    : body = '', status = 200, fail = false {
    hangs = true;
  }

  /// Yanıt [release] çağrılana dek kapıda bekler; sonra `{"ads": <result>}`.
  RemoteStub.gated({this.seed = true, bool result = false})
    : body = '', status = 200, fail = false {
    gated = true;
    _result = result;
  }

  bool hangs = false;
  bool gated = false;
  bool _result = false;
  final Completer<void> _gate = Completer<void>();
  final bool? seed;
  final String body;
  final int status;
  final bool fail;
  int requests = 0;

  /// Kapılı stub'ı serbest bırakır: yanıt `{"ads": <result>}` olarak döner.
  void release() {
    if (!_gate.isCompleted) _gate.complete();
  }

  RemoteAdsSwitch build() => RemoteAdsSwitch(
    client: MockClient((request) async {
      requests++;
      if (hangs) await Completer<void>().future;
      if (gated) {
        await _gate.future;
        return http.Response('{"ads": $_result}', status);
      }
      if (fail) throw http.ClientException('ağ yok');
      return http.Response(body, status);
    }),
  );
}

/// Sahte servis + bellek içi tercih + sahte uzaktan anahtarla kurulu denetleyici.
class AdsRig {
  AdsRig({
    bool enabled = true,
    RemoteStub? remote,
    AdConsentStatus? consent,
    FakeAdsService? service,
    AppConfig? config,
    bool isRelease = false,
  }) : service = service ?? FakeAdsService(),
       remote = remote ?? RemoteStub.on(),
       consents = AdConsentRepository() {
    SharedPreferences.setMockInitialValues({
      if (this.remote.seed != null) RemoteAdsSwitch.cacheKey: this.remote.seed!,
    });
    controller = AdsController(
      config: config ?? adsConfig(enabled: enabled),
      service: this.service,
      consentRepository: consents,
      remoteSwitch: this.remote.build(),
      isRelease: isRelease,
    );
    initialConsent = consent;
  }

  final FakeAdsService service;
  final RemoteStub remote;
  final AdConsentRepository consents;
  late final AdsController controller;
  AdConsentStatus? initialConsent;

  /// Denetleyiciyi başlatır (önceden kayıtlı rıza varsa yazar).
  Future<AdsRig> started() async {
    final c = initialConsent;
    if (c != null) await consents.write(c);
    await controller.start();
    // Arka plan tazeleme bitsin (testler belirleyici). Kapılı stub'da tazeleme
    // test `release()` çağırana dek sürer; burada beklenmez.
    if (!remote.gated) await controller.refreshing;
    return this;
  }
}
