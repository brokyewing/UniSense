import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unisense/data/repositories/remote_ads_switch.dart';

RemoteAdsSwitch _switch(
  Future<http.Response> Function(http.Request) handler, {
  Duration timeout = const Duration(seconds: 3),
}) => RemoteAdsSwitch(client: MockClient(handler), timeout: timeout);

void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test('adres: web sitesindeki tek dosya', () {
    expect(
      RemoteAdsSwitch.defaultUrl.toString(),
      'https://www.unisense.com.tr/mobil-ayar.json',
    );
  });

  test('hiç değer yok: önbellek kapalı', () async {
    expect(await RemoteAdsSwitch().cached(), isFalse);
  });

  test('{"ads": false} → kapalı', () async {
    final s = _switch((_) async => http.Response('{"ads": false}', 200));
    expect(await s.refresh(), isFalse);
  });

  test('{"ads": true} → açık ve önbelleğe yazılır', () async {
    final s = _switch((_) async => http.Response('{"ads": true}', 200));
    expect(await s.refresh(), isTrue);
    expect(await RemoteAdsSwitch().cached(), isTrue);
  });

  test('hata (500) ve önbellek yok → kapalı', () async {
    final s = _switch((_) async => http.Response('', 500));
    expect(await s.refresh(), isFalse);
  });

  test('ağ hatası ve önbellek yok → kapalı', () async {
    final s = _switch((_) async => throw http.ClientException('ağ yok'));
    expect(await s.refresh(), isFalse);
  });

  test('hata olunca SON BİLİNEN değer kullanılır', () async {
    await _switch(
      (_) async => http.Response('{"ads": true}', 200),
    ).refresh();
    for (final fail in <Future<http.Response> Function(http.Request)>[
      (_) async => http.Response('', 503),
      (_) async => throw http.ClientException('ağ yok'),
      (_) async => http.Response('bozuk{', 200),
    ]) {
      expect(await _switch(fail).refresh(), isTrue);
    }
    // Sonra kapatılırsa yeni değer geçerli olur.
    expect(
      await _switch((_) async => http.Response('{"ads": false}', 200)).refresh(),
      isFalse,
    );
    expect(await RemoteAdsSwitch().cached(), isFalse);
  });

  test('geçersiz gövde: bool olmayan / eksik alan → kapalı', () async {
    for (final body in [
      '{"ads": "true"}',
      '{"ads": 1}',
      '{"ads": null}',
      '{}',
      '[]',
      'true',
      '',
    ]) {
      final s = _switch((_) async => http.Response(body, 200));
      expect(await s.refresh(), isFalse, reason: body);
    }
  });

  test('zaman aşımı: son bilinen değer (yoksa kapalı)', () async {
    final never = Completer<http.Response>();
    final s = _switch(
      (_) => never.future,
      timeout: const Duration(milliseconds: 20),
    );
    expect(await s.refresh(), isFalse);
  });
}
