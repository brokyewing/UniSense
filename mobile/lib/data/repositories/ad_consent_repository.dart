import 'dart:convert';

import 'package:shared_preferences/shared_preferences.dart';

import '../../domain/ad_policy.dart';

/// KVKK reklam rızası kaydı. Biçim web ile aynı: `{v:1,status,at}`
/// (`frontend/src/lib/ads.ts`). Bozuk ya da bilinmeyen kayıt "karar yok" sayılır.
class AdConsentRepository {
  AdConsentRepository({Future<SharedPreferences> Function()? prefs})
    : _prefs = prefs ?? SharedPreferences.getInstance;

  static const key = 'unisense_ad_consent';

  final Future<SharedPreferences> Function() _prefs;

  Future<AdConsentStatus?> read() async {
    try {
      final raw = (await _prefs()).getString(key);
      if (raw == null || raw.isEmpty) return null;
      final data = jsonDecode(raw);
      if (data is! Map || data['v'] != 1) return null;
      return switch (data['status']) {
        'granted' => AdConsentStatus.granted,
        'denied' => AdConsentStatus.denied,
        _ => null,
      };
    } catch (_) {
      return null;
    }
  }

  /// Kalıcı yazıldıysa true; yazılamazsa false (seçim yalnız oturum için tutulur).
  Future<bool> write(AdConsentStatus status, {DateTime? now}) async {
    try {
      final at = (now ?? DateTime.now()).millisecondsSinceEpoch;
      return await (await _prefs()).setString(
        key,
        jsonEncode({'v': 1, 'status': status.name, 'at': at}),
      );
    } catch (_) {
      return false;
    }
  }

  Future<void> clear() async {
    try {
      await (await _prefs()).remove(key);
    } catch (_) {
      // yoksay
    }
  }
}
