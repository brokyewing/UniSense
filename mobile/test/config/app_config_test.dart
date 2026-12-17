import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/config/app_config.dart';

void main() {
  test('hiç değer yoksa güvenli varsayılanlar: reklam ve Sentry kapalı', () {
    final c = AppConfig.fromValues();
    expect(c.apiBaseUrl, AppConfig.defaultApiBaseUrl);
    expect(c.adsEnabled, isFalse);
    expect(c.sentryDsn, '');
    expect(c.sentryEnabled, isFalse);
  });

  test('--dart-define verilmemişse fromEnvironment varsayılanları verir', () {
    final c = AppConfig.fromEnvironment();
    expect(c.adsEnabled, isFalse);
    expect(c.sentryEnabled, isFalse);
    expect(c.apiBaseUrl, AppConfig.defaultApiBaseUrl);
  });

  test('geçerli değerler kabul edilir; sondaki / atılır', () {
    final c = AppConfig.fromValues(
      apiBaseUrl: 'http://10.0.2.2:8000/',
      adsEnabled: 'true',
      sentryDsn: 'https://key@glitch.example/1',
    );
    expect(c.apiBaseUrl, 'http://10.0.2.2:8000');
    expect(c.adsEnabled, isTrue);
    expect(c.sentryEnabled, isTrue);
  });

  test('ADS_ENABLED yalnız tam "true" ile açılır', () {
    for (final v in ['TRUE', 'True', ' true', 'true ', '1', 'yes', '']) {
      expect(
        AppConfig.fromValues(adsEnabled: v).adsEnabled,
        isFalse,
        reason: v,
      );
    }
    expect(AppConfig.fromValues(adsEnabled: 'true').adsEnabled, isTrue);
  });

  test('proje kimliği olmayan / bozuk Sentry DSN kapalı sayılır', () {
    for (final bad in [
      'https://glitch.example/',
      'https://glitch.example',
      'https://key@glitch.example/',
      'https://glitch.example/1',
      'not a dsn',
    ]) {
      expect(
        AppConfig.fromValues(sentryDsn: bad).sentryEnabled,
        isFalse,
        reason: bad,
      );
    }
  });

  test('banner birimi kimlikleri: varsayılan boş, kırpılarak okunur', () {
    final empty = AppConfig.fromValues();
    expect(empty.admobBannerAndroid, '');
    expect(empty.admobBannerIos, '');
    expect(AppConfig.fromEnvironment().admobBannerAndroid, '');

    final c = AppConfig.fromValues(
      admobBannerAndroid: ' ca-app-pub-1/2 ',
      admobBannerIos: 'ca-app-pub-3/4',
    );
    expect(c.admobBannerAndroid, 'ca-app-pub-1/2');
    expect(c.admobBannerIos, 'ca-app-pub-3/4');
  });

  test('geçersiz değerler varsayılana düşer', () {
    for (final bad in ['', 'abc', 'ftp://x.y', 'https://', '   ']) {
      final c = AppConfig.fromValues(
        apiBaseUrl: bad,
        adsEnabled: 'evet',
        sentryDsn: bad,
      );
      expect(c.apiBaseUrl, AppConfig.defaultApiBaseUrl, reason: bad);
      expect(c.adsEnabled, isFalse, reason: bad);
      expect(c.sentryEnabled, isFalse, reason: bad);
    }
  });
}
