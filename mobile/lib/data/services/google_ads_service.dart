import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:google_mobile_ads/google_mobile_ads.dart';

import 'ads_service.dart';

/// `google_mobile_ads` + UMP ile gerçek uygulama. Kaynaklar:
/// developers.google.com/admob/flutter/{quick-start,privacy,targeting,banner}.
///
/// Yapıcı SDK'ya DOKUNMAZ; hiçbir yöntem KVKK rızasından önce çağrılmaz.
class GoogleAdsService implements AdsService {
  @override
  Future<void> configureRequests() {
    // Kitle 13-19 yaş: teen muamelesi; en yüksek içerik derecesi G (karar S4).
    return MobileAds.instance.updateRequestConfiguration(
      RequestConfiguration(
        ageRestrictedTreatment: AgeRestrictedTreatment.teen,
        maxAdContentRating: MaxAdContentRating.g,
      ),
    );
  }

  @override
  Future<bool> gatherConsent() async {
    final updated = Completer<void>();
    ConsentInformation.instance.requestConsentInfoUpdate(
      ConsentRequestParameters(),
      () => updated.complete(),
      // Hata olsa da canRequestAds önceki oturumun durumunu kullanır.
      (FormError error) => updated.complete(),
    );
    await updated.future;
    final done = Completer<void>();
    unawaited(
      ConsentForm.loadAndShowConsentFormIfRequired((_) {
        if (!done.isCompleted) done.complete();
      }),
    );
    await done.future;
    return ConsentInformation.instance.canRequestAds();
  }

  @override
  Future<bool> privacyOptionsRequired() async =>
      await ConsentInformation.instance.getPrivacyOptionsRequirementStatus() ==
      PrivacyOptionsRequirementStatus.required;

  @override
  Future<void> showPrivacyOptions() {
    final done = Completer<void>();
    unawaited(
      ConsentForm.showPrivacyOptionsForm((_) {
        if (!done.isCompleted) done.complete();
      }),
    );
    return done.future;
  }

  @override
  Future<void> initialize() async {
    await MobileAds.instance.initialize();
  }

  @override
  Future<AdBannerHandle?> createBanner({
    required String adUnitId,
    required int width,
    required String contentUrl,
    required VoidCallback onLoaded,
    required VoidCallback onFailed,
  }) async {
    final size = await AdSize.getLargeAnchoredAdaptiveBannerAdSize(width);
    if (size == null) return null;
    late final _GoogleBanner handle;
    final ad = BannerAd(
      adUnitId: adUnitId,
      size: size,
      // Kişiselleştirilmemiş istek; içerik bağlamı için web karşılığı URL.
      request: AdRequest(nonPersonalizedAds: true, contentUrl: contentUrl),
      listener: BannerAdListener(
        onAdLoaded: (_) => onLoaded(),
        onAdFailedToLoad: (ad, _) {
          ad.dispose();
          handle.markFailed();
          onFailed();
        },
      ),
    );
    handle = _GoogleBanner(ad, size.width, size.height);
    return handle;
  }
}

class _GoogleBanner implements AdBannerHandle {
  _GoogleBanner(this._ad, this.width, this.height);

  final BannerAd _ad;
  var _failed = false;
  var _disposed = false;

  @override
  final int width;
  @override
  final int height;

  void markFailed() => _failed = true;

  @override
  Future<void> load() => _ad.load();

  @override
  Widget build(BuildContext context) =>
      _failed || _disposed ? const SizedBox.shrink() : AdWidget(ad: _ad);

  @override
  void dispose() {
    if (_disposed) return;
    _disposed = true;
    // Başarısızlıkta SDK nesnesi zaten bırakıldı.
    if (!_failed) _ad.dispose();
  }
}
