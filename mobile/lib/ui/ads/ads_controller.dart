import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../config/app_config.dart';
import '../../data/repositories/ad_consent_repository.dart';
import '../../data/repositories/remote_ads_switch.dart';
import '../../data/services/ads_service.dart';
import '../../domain/ad_policy.dart';

/// Uygulama genelinde reklam durumu: yapılandırma + uzaktan anahtar + KVKK
/// rızası + UMP. Banner ViewModel'leri bunu dinler.
///
/// Kesin sıra: KVKK rızası verilmeden [AdsService]'in HİÇBİR yöntemi çağrılmaz.
/// `ADS_ENABLED=false` ise (varsayılan) hiçbir yan etki yoktur: ne tercih
/// okunur, ne ağ isteği atılır.
class AdsController extends ChangeNotifier {
  AdsController({
    required this.config,
    required this._service,
    required AdConsentRepository consentRepository,
    required RemoteAdsSwitch remoteSwitch,
    this._isRelease = kReleaseMode,
  }) : _consents = consentRepository,
       _remote = remoteSwitch,
       _ready = !config.adsEnabled;

  final AppConfig config;
  final bool _isRelease;
  final AdsService _service;
  final AdConsentRepository _consents;
  final RemoteAdsSwitch _remote;

  bool _ready;
  bool _disposed = false;
  bool _remoteOn = false;
  AdConsentStatus? _consent;
  bool _canRequestAds = false;
  bool _privacyOptionsRequired = false;
  bool _initialized = false;
  Future<void>? _preparing;
  Future<void>? _initializing;

  /// Başlangıç okumaları bitti mi? `ADS_ENABLED=false` ise baştan true.
  bool get ready => _ready;

  AdConsentStatus? get consent => _consent;

  bool get remoteEnabled => _remoteOn;

  bool get canRequestAds => _canRequestAds;

  bool get privacyOptionsRequired => _privacyOptionsRequired;

  /// `ADS_ENABLED` ∧ uzaktan anahtar açık: reklam özelliği kullanıcıya görünür.
  bool get active => config.adsEnabled && _remoteOn;

  /// İlk içerik ekranından önce KVKK rıza ekranı gösterilmeli mi?
  bool get needsConsentPrompt => _ready && active && _consent == null;

  /// Açılışta: tercih + uzaktan anahtar okunur; rıza zaten verilmişse UMP hazırlanır.
  Future<void> start() async {
    if (!config.adsEnabled) return;
    _consent = await _consents.read();
    final override = config.effectiveRemoteOverride(isRelease: _isRelease);
    if (override != null) {
      _remoteOn = override; // yalnız geliştirme: ağ okuması yok
    } else {
      // Son bilinen değerle HEMEN hazır ol (hiç değer yoksa kapalı); ağdan
      // tazeleme arkada sürer ve açılışı bekletmez.
      _remoteOn = await _remote.cached();
      refreshing = _refreshRemote();
    }
    _ready = true;
    _notify();
    if (active && _consent == AdConsentStatus.granted) {
      await _prepare();
    }
  }

  /// Arka plandaki uzaktan anahtar tazelemesi (testler bekleyebilir).
  Future<void> refreshing = Future<void>.value();

  /// Taze değer yalnız KAPATMAYI canlı uygular; açma bir sonraki açılışta
  /// (önbellek) geçerli olur — oturum ortasında rıza ekranı çıkmasın.
  Future<void> _refreshRemote() async {
    final fresh = await _remote.refresh();
    if (!fresh && _remoteOn) {
      _remoteOn = false;
      _notify();
    }
  }

  /// "İzin ver": rıza kaydedilir, ardından SDK/UMP hazırlanır.
  Future<void> grant() async {
    if (!active) return;
    _consent = AdConsentStatus.granted;
    _notify();
    await _consents.write(AdConsentStatus.granted);
    await _prepare();
  }

  /// "Reddet" ya da rızayı geri alma: kayıt yazılır, banner'lar kalkar.
  Future<void> deny() async {
    _consent = AdConsentStatus.denied;
    _notify();
    await _consents.write(AdConsentStatus.denied);
  }

  /// UMP gizlilik seçenekleri formu (AEA/UK/CH için gerekliyse).
  Future<void> showPrivacyOptions() async {
    if (_consent != AdConsentStatus.granted) return;
    try {
      await _service.showPrivacyOptions();
      _canRequestAds = await _service.gatherConsent();
    } catch (e) {
      debugPrint('UMP gizlilik seçenekleri açılamadı: $e');
    }
    _notify();
  }

  /// `initialize` ilk reklam gerektiğinde, bir kez (rıza + canRequestAds sonrası).
  Future<void> ensureInitialized() {
    if (_initialized) return Future<void>.value();
    return _initializing ??= () async {
      try {
        await _service.initialize();
        _initialized = true;
      } finally {
        _initializing = null;
      }
    }();
  }

  /// Banner kurar (yalnız `initialize` sonrası, rıza + canRequestAds varken).
  Future<AdBannerHandle?> createBanner({
    required String adUnitId,
    required int width,
    required String contentUrl,
    required VoidCallback onLoaded,
    required VoidCallback onFailed,
  }) => _service.createBanner(
    adUnitId: adUnitId,
    width: width,
    contentUrl: contentUrl,
    onLoaded: onLoaded,
    onFailed: onFailed,
  );

  Future<void> _prepare() {
    return _preparing ??= () async {
      try {
        await _service.configureRequests();
        if (!active) return; // arada uzaktan kapatıldı: UMP adımlarına geçme
        final canRequest = await _service.gatherConsent();
        if (!active) {
          // gatherConsent sürerken kapatıldı: "izin var" değeri kalmasın.
          _canRequestAds = false;
          return;
        }
        _canRequestAds = canRequest;
        _privacyOptionsRequired = await _service.privacyOptionsRequired();
      } catch (e) {
        // UMP/SDK hatası: güvenli taraf = reklam yok.
        debugPrint('Reklam hazırlığı başarısız: $e');
        _canRequestAds = false;
      } finally {
        _preparing = null;
        _notify(); // erken çıkışta da dinleyiciler haberdar olur
      }
    }();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
