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
  });

  static const String defaultApiBaseUrl = 'https://unisense-api.onrender.com';

  /// Ham (string) değerlerden doğrulanmış yapılandırma üretir.
  factory AppConfig.fromValues({
    String? apiBaseUrl,
    String? adsEnabled,
    String? sentryDsn,
  }) {
    return AppConfig(
      apiBaseUrl: _validHttpUrl(apiBaseUrl) ?? defaultApiBaseUrl,
      adsEnabled: adsEnabled == 'true',
      sentryDsn: _validSentryDsn(sentryDsn),
    );
  }

  /// `--dart-define` değerlerini okur (const olmak zorunda).
  factory AppConfig.fromEnvironment() {
    return AppConfig.fromValues(
      apiBaseUrl: const String.fromEnvironment('API_BASE_URL'),
      adsEnabled: const String.fromEnvironment('ADS_ENABLED'),
      sentryDsn: const String.fromEnvironment('SENTRY_DSN'),
    );
  }

  final String apiBaseUrl;
  final bool adsEnabled;
  final String sentryDsn;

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
