import 'package:flutter/widgets.dart';

/// Yüklenmiş ya da yüklenecek tek bir banner (SDK nesnesinin soyutlaması).
abstract class AdBannerHandle {
  /// Reklamın düzen yüksekliği (dp); boyut bilindiği anda yer ayrılır.
  int get height;

  /// Reklamın düzen genişliği (dp).
  int get width;

  /// Reklam isteğini yapar. Ekran örneği başına EN FAZLA bir kez çağrılır.
  Future<void> load();

  /// `load()` başarıyla bittikten sonra gösterilecek widget.
  Widget build(BuildContext context);

  /// SDK kaynaklarını bırakır.
  void dispose();
}

/// Reklam SDK'sının (google_mobile_ads + UMP) soyut arayüzü.
///
/// Sıra (iş emri §5): KVKK rızası yoksa bu arayüzün HİÇBİR yöntemi çağrılmaz.
/// Rıza varsa: [configureRequests] → [gatherConsent] → ([canRequestAds] ise)
/// ilk reklam gerektiğinde [initialize] → [createBanner].
abstract class AdsService {
  /// `updateRequestConfiguration(teen + maxAdContentRating G)`. `initialize`'dan ÖNCE.
  Future<void> configureRequests();

  /// UMP: `requestConsentInfoUpdate` → `loadAndShowConsentFormIfRequired`;
  /// sonunda `canRequestAds()` değerini döndürür.
  Future<bool> gatherConsent();

  /// UMP gizlilik seçenekleri girişi (AEA/UK/CH) gerekli mi?
  Future<bool> privacyOptionsRequired();

  /// UMP gizlilik seçenekleri formunu gösterir.
  Future<void> showPrivacyOptions();

  /// `MobileAds.instance.initialize()`.
  Future<void> initialize();

  /// Anchored adaptive banner kurar (henüz `load` etmez). Boyut alınamazsa `null`.
  Future<AdBannerHandle?> createBanner({
    required String adUnitId,
    required int width,
    required String contentUrl,
    required VoidCallback onLoaded,
    required VoidCallback onFailed,
  });
}
