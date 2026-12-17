import 'package:flutter/foundation.dart' show kReleaseMode;
import 'package:sentry_flutter/sentry_flutter.dart' show Dsn;

/// Derleme zamanı yapılandırması (ADR-5).
///
/// Değerler `--dart-define-from-file=config/<ortam>.json` ile gelir.
/// Eksik ya da geçersiz değerde güvenli varsayılan kullanılır:
/// reklam kapalı, Sentry kapalı.
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    required this.adsEnabled,
    required this.sentryDsn,
    this.admobBannerAndroid = '',
    this.admobBannerIos = '',
    this.adsRemoteOverride,
  });

  static const String defaultApiBaseUrl = 'https://unisense-api.onrender.com';

  /// Ham (string) değerlerden doğrulanmış yapılandırma üretir.
  factory AppConfig.fromValues({
    String? apiBaseUrl,
    String? adsEnabled,
    String? sentryDsn,
    String? admobBannerAndroid,
    String? admobBannerIos,
    String? adsRemoteOverride,
  }) {
    return AppConfig(
      adsRemoteOverride: switch (adsRemoteOverride) {
        'on' => true,
        'off' => false,
        _ => null,
      },
      apiBaseUrl: _validHttpUrl(apiBaseUrl) ?? defaultApiBaseUrl,
      adsEnabled: adsEnabled == 'true',
      sentryDsn: _validSentryDsn(sentryDsn),
      admobBannerAndroid: (admobBannerAndroid ?? '').trim(),
      admobBannerIos: (admobBannerIos ?? '').trim(),
    );
  }

  /// `--dart-define` değerlerini okur (const olmak zorunda).
  factory AppConfig.fromEnvironment() {
    return AppConfig.fromValues(
      apiBaseUrl: const String.fromEnvironment('API_BASE_URL'),
      adsEnabled: const String.fromEnvironment('ADS_ENABLED'),
      sentryDsn: const String.fromEnvironment('SENTRY_DSN'),
      admobBannerAndroid: const String.fromEnvironment('ADMOB_BANNER_ANDROID'),
      admobBannerIos: const String.fromEnvironment('ADMOB_BANNER_IOS'),
      adsRemoteOverride: const String.fromEnvironment('ADS_REMOTE_OVERRIDE'),
    );
  }

  /// Yalnız geliştirme: `ADS_REMOTE_OVERRIDE` = `on`/`off` uzaktan anahtarı
  /// geçersiz kılar (`null` = geçersiz kılma yok).
  final bool? adsRemoteOverride;

  /// Release'te HER ZAMAN `null`: üretimde uzaktan anahtar geçersiz kılınamaz.
  bool? effectiveRemoteOverride({bool isRelease = kReleaseMode}) =>
      isRelease ? null : adsRemoteOverride;

  final String apiBaseUrl;
  final bool adsEnabled;
  final String sentryDsn;

  /// Gerçek banner birimi kimlikleri (yalnız release'te kullanılır; boş = reklam yok).
  final String admobBannerAndroid;
  final String admobBannerIos;

  bool get sentryEnabled => sentryDsn.isNotEmpty;

  /// Sentry'nin kendi ayrıştırıcısıyla doğrulanmış DSN; geçersizse boş (Sentry kapalı).
  static String _validSentryDsn(String? raw) {
    final value = (raw ?? '').trim();
    if (value.isEmpty) return '';
    try {
      final dsn = Dsn.parse(value);
      if (dsn.publicKey.isEmpty || dsn.projectId.isEmpty) return '';
      return value;
    } catch (_) {
      return '';
    }
  }

  /// Geçerli http(s) adresini (sondaki `/` olmadan) döndürür; değilse null.
  static String? _validHttpUrl(String? raw) {
    final value = (raw ?? '').trim();
    if (value.isEmpty) return null;
    final uri = Uri.tryParse(value);
    if (uri == null ||
        !uri.hasAuthority ||
        uri.host.isEmpty ||
        (uri.scheme != 'https' && uri.scheme != 'http')) {
      return null;
    }
    return value.endsWith('/') ? value.substring(0, value.length - 1) : value;
  }
}
