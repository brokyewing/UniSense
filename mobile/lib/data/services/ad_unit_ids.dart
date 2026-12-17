/// Banner reklam birimi kimliği seçimi.
///
/// `!kReleaseMode` iken HER ZAMAN Google'ın resmî test kimliği kullanılır
/// (geliştirme/test sırasında gerçek birimle istek atmak hesabı askıya
/// aldırabilir: developers.google.com/admob/flutter/banner, "Always test with
/// test ads"). Gerçek kimlik yalnız release derlemesinde ve yapılandırmadan gelir.
class AdUnitIds {
  const AdUnitIds._();

  /// Android demo birimi: anchored adaptive banner.
  /// Kaynak: developers.google.com/admob/android/test-ads (Demo ad units).
  static const androidTestBanner = 'ca-app-pub-3940256099942544/9214589741';

  /// iOS demo birimi: adaptive banner (developers.google.com/admob/flutter/banner).
  static const iosTestBanner = 'ca-app-pub-3940256099942544/2435281174';

  /// Örnek uygulama kimliği (yalnız test; manifestte gradle yerleştirir).
  static const sampleAppId = 'ca-app-pub-3940256099942544~3347511713';

  /// Kullanılacak banner birimi; reklam istenemiyorsa `null`.
  ///
  /// - Release dışı: platformun test kimliği (yapılandırma yok sayılır).
  /// - Release: yapılandırılmış kimlik; boşsa `null` (banner istenmez).
  static String? banner({
    required bool isAndroid,
    required bool isRelease,
    String configuredAndroid = '',
    String configuredIos = '',
  }) {
    if (!isRelease) return isAndroid ? androidTestBanner : iosTestBanner;
    final configured = (isAndroid ? configuredAndroid : configuredIos).trim();
    return configured.isEmpty ? null : configured;
  }
}
