import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:unisense/data/repositories/ad_consent_repository.dart';
import 'package:unisense/domain/ad_policy.dart';

void main() {
  late AdConsentRepository repo;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    repo = AdConsentRepository();
  });

  test('kayıt yokken karar yok (null)', () async {
    expect(await repo.read(), isNull);
  });

  test('yaz → oku; biçim web ile aynı {v:1,status,at}', () async {
    final at = DateTime.utc(2026, 12, 16, 9);
    expect(await repo.write(AdConsentStatus.granted, now: at), isTrue);
    expect(await repo.read(), AdConsentStatus.granted);

    final raw = (await SharedPreferences.getInstance()).getString(
      'unisense_ad_consent',
    );
    expect(jsonDecode(raw!), {
      'v': 1,
      'status': 'granted',
      'at': at.millisecondsSinceEpoch,
    });

    await repo.write(AdConsentStatus.denied);
    expect(await repo.read(), AdConsentStatus.denied);
  });

  test('temizle → karar yok', () async {
    await repo.write(AdConsentStatus.granted);
    await repo.clear();
    expect(await repo.read(), isNull);
  });

  test('bozuk / bilinmeyen sürüm / bilinmeyen durum → karar yok', () async {
    for (final raw in [
      'bozuk{',
      '[]',
      '"granted"',
      '{"v":2,"status":"granted"}',
      '{"status":"granted"}',
      '{"v":1,"status":"belki"}',
      '{"v":1}',
      '',
    ]) {
      SharedPreferences.setMockInitialValues({'unisense_ad_consent': raw});
      expect(await AdConsentRepository().read(), isNull, reason: raw);
    }
  });
}
