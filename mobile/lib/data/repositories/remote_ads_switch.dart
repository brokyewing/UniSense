import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

/// Uzaktan kapatma anahtarı (ADR-5): `https://www.unisense.com.tr/mobil-ayar.json`
/// → `{"ads": false}`.
///
/// Güvenli taraf KAPALIDIR: dosya hiç okunamadıysa ve önbellekte değer yoksa
/// reklam kapalı. Hata ya da geçersiz gövdede son bilinen değer kullanılır.
class RemoteAdsSwitch {
  RemoteAdsSwitch({
    http.Client? client,
    Future<SharedPreferences> Function()? prefs,
    Uri? url,
    this.timeout = const Duration(seconds: 3),
  }) : _client = client ?? http.Client(),
       _prefs = prefs ?? SharedPreferences.getInstance,
       url = url ?? defaultUrl;

  static final Uri defaultUrl = Uri.parse(
    'https://www.unisense.com.tr/mobil-ayar.json',
  );
  static const cacheKey = 'unisense_remote_ads';

  final http.Client _client;
  final Future<SharedPreferences> Function() _prefs;
  final Uri url;
  final Duration timeout;

  /// Son bilinen değer; hiç yoksa `false`.
  Future<bool> cached() async {
    try {
      return (await _prefs()).getBool(cacheKey) ?? false;
    } catch (_) {
      return false;
    }
  }

  /// Dosyayı çeker, başarılıysa önbelleğe yazar ve değeri döndürür.
  /// Ağ hatası, zaman aşımı, 200 dışı yanıt ya da `ads` alanı bool değilse
  /// son bilinen değere ([cached]) döner.
  Future<bool> refresh() async {
    try {
      final response = await _client.get(url).timeout(timeout);
      if (response.statusCode != 200) return await cached();
      final body = jsonDecode(utf8.decode(response.bodyBytes));
      final ads = body is Map ? body['ads'] : null;
      if (ads is! bool) return await cached();
      try {
        await (await _prefs()).setBool(cacheKey, ads);
      } catch (_) {
        // Yazılamadı: değer bu oturum için yine de geçerli.
      }
      return ads;
    } catch (_) {
      return cached();
    }
  }
}
