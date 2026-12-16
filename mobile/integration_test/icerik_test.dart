import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:unisense/app.dart';
import 'package:unisense/config/app_config.dart';
import 'package:unisense/data/models/bolum.dart';
import 'package:unisense/data/models/ozet.dart';
import 'package:unisense/data/models/takvim.dart';
import 'package:unisense/data/repositories/bolum_repository.dart';
import 'package:unisense/data/repositories/ozet_repository.dart';
import 'package:unisense/data/repositories/takvim_repository.dart';
import 'package:unisense/data/services/api_client.dart';
import 'package:unisense/data/services/cache_store.dart';

// Ağsız: sahte repository'lerle içerik akışını gezer. Fikstür dosyalarına
// bağlı değildir (cihazda `test/` klasörü yoktur); küçük sabit veri kullanır.

ApiClient _api() => ApiClient(baseUrl: 'http://127.0.0.1:9');
CacheStore _cache() =>
    CacheStore(directoryProvider: () async => Directory.systemTemp);

class _Bolum extends BolumRepository {
  _Bolum() : super(api: _api(), cache: _cache());

  @override
  Stream<BolumCatalog> watchCatalog() => Stream.value(
    const BolumCatalog(
      total: 2,
      items: [
        BolumSummary(
          slug: 'tip',
          name: 'Tıp',
          category: 'saglik',
          programCount: 1,
          summary: 'Hekim yetiştirir.',
        ),
        BolumSummary(
          slug: 'hukuk',
          name: 'Hukuk',
          category: 'sosyal_hukuk',
          programCount: 1,
          summary: 'Hukukçu yetiştirir.',
        ),
      ],
    ),
  );

  @override
  Stream<BolumDetail> watchDetail(String slug) => Stream.value(
    BolumDetail(
      slug: slug,
      name: slug == 'tip' ? 'Tıp' : 'Hukuk',
      programCount: 1,
      dataYili: 2026,
      content: '**🎓 Bölüm Nedir:**\nRehber metni.\n* Madde bir',
      programs: const [
        BolumProgram(
          departmentCode: '1',
          universityName: 'ÖRNEK ÜNİVERSİTESİ',
          universityType: 'DEVLET',
          city: 'ANKARA',
          baseScore: 500.5,
          baseRank: 1000,
          quota: 10,
        ),
      ],
    ),
  );
}

const _kartlar = [
  OzetKart(
    slug: 'bir',
    ders: 'Matematik',
    seviye: 'TYT',
    konu: 'Konu 1',
    baslik: 'Birinci Özet',
    ozet: 'Kısa özet.',
    maddeler: ['a + b = b + a'],
    aciklama: ['Konu anlatımı paragrafı.'],
    ilgili: ['iki'],
  ),
  OzetKart(
    slug: 'iki',
    ders: 'Matematik',
    seviye: 'TYT',
    konu: 'Konu 2',
    baslik: 'İkinci Özet',
    ozet: 'Kısa özet 2.',
    maddeler: ['x² = x · x'],
    ilgili: ['bir'],
  ),
];

class _Ozet extends OzetRepository {
  _Ozet() : super(api: _api(), cache: _cache());

  @override
  Stream<OzetListe> watchList() =>
      Stream.value(const OzetListe(notLine: 'Test notu.', kartlar: _kartlar));
}

class _Takvim extends TakvimRepository {
  _Takvim() : super(api: _api(), cache: _cache());

  @override
  Stream<TakvimData> watch() => Stream.value(
    const TakvimData(
      yaklasan: [
        TakvimEvent(
          id: 'yks',
          sinav: 'YKS',
          tamAd: 'Yükseköğretim Kurumları Sınavı',
          tur: 'sinav',
          tarih: '2027-06-19',
          bitis: '2027-06-20',
          kalanGun: 186,
        ),
      ],
    ),
  );
}

Future<void> _tab(WidgetTester tester, String label) async {
  await tester.tap(
    find.descendant(of: find.byType(NavigationBar), matching: find.text(label)),
  );
  await tester.pumpAndSettle();
}

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('içerik akışı: bölüm, özet, takvim (ağsız)', (tester) async {
    await tester.pumpWidget(
      UniSenseApp(
        config: AppConfig.fromValues(),
        apiClient: _api(),
        cacheStore: _cache(),
        bolumRepository: _Bolum(),
        ozetRepository: _Ozet(),
        takvimRepository: _Takvim(),
        clock: () => DateTime(2026, 12, 15, 12),
      ),
    );
    await tester.pumpAndSettle();

    // Bölüm kataloğu → detay → geri.
    await _tab(tester, 'Bölümler');
    expect(find.text('Bölüm Rehberi'), findsOneWidget);
    await tester.tap(find.text('Hukuk').first);
    await tester.pumpAndSettle();
    expect(find.text('ÖRNEK ÜNİVERSİTESİ'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Bölüm Rehberi'), findsOneWidget);
    expect(find.text('ÖRNEK ÜNİVERSİTESİ'), findsNothing);

    // Özet listesi → detay → ilgili özet → geri → geri.
    await _tab(tester, 'Özetler');
    await tester.tap(find.text('Birinci Özet'));
    await tester.pumpAndSettle();
    expect(find.text('Konu anlatımı'), findsOneWidget);
    await tester.scrollUntilVisible(find.text('İkinci Özet'), 300);
    await tester.tap(find.text('İkinci Özet'));
    await tester.pumpAndSettle();
    expect(find.text('x² = x · x'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('a + b = b + a'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Formül Özetleri'), findsOneWidget);

    // Takvim.
    await _tab(tester, 'Takvim');
    expect(find.text('Sınav Takvimi'), findsOneWidget);
    expect(find.text('Yükseköğretim Kurumları Sınavı'), findsOneWidget);
    expect(find.text('186 gün'), findsOneWidget);
  });
}
