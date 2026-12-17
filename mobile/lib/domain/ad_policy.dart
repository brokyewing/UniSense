/// KVKK reklam rızası durumu (web'deki `AdConsent` ile aynı değerler).
enum AdConsentStatus { granted, denied }

/// Reklam kapısı: saf kurallar, yan etkisiz (web'deki `ads.ts` + `adContent.ts`).
///
/// Banner YALNIZ şu koşulların hepsi doğruyken istenir: `ADS_ENABLED` ∧ uzaktan
/// anahtar ∧ KVKK=granted ∧ UMP `canRequestAds` ∧ izinli rota ∧ içerik hazır ∧
/// bu ekran örneğinde henüz istek yok.
class AdPolicy {
  const AdPolicy._();

  /// İzin listesi: yalnız içerik temelli ekranlar (`/bolum/:slug`,
  /// `/ozet/:slug`, `/takvim`). Diğer her yol reklamsızdır.
  static final List<RegExp> _routePatterns = [
    RegExp(r'^/bolum/[^/]+$'),
    RegExp(r'^/ozet/[^/]+$'),
    RegExp(r'^/takvim$'),
  ];

  /// Sondaki `/` ve sorgu/parça atılarak karşılaştırılır.
  static bool isAdRoute(String location) {
    final path = Uri.tryParse(location)?.path ?? location;
    final normalized = path.length > 1
        ? path.replaceAll(RegExp(r'/+$'), '')
        : path;
    return _routePatterns.any((re) => re.hasMatch(normalized));
  }

  static bool mayRequest({
    required bool adsEnabled,
    required bool remoteEnabled,
    required AdConsentStatus? consent,
    required bool canRequestAds,
    required String location,
    required bool contentReady,
    required bool alreadyRequested,
  }) {
    return adsEnabled &&
        remoteEnabled &&
        consent == AdConsentStatus.granted &&
        canRequestAds &&
        isAdRoute(location) &&
        contentReady &&
        !alreadyRequested;
  }
}
