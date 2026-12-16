import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:unisense/data/repositories/bolum_repository.dart';
import 'package:unisense/data/repositories/cached_json.dart';
import 'package:unisense/data/repositories/ozet_repository.dart';
import 'package:unisense/data/repositories/takvim_repository.dart';
import 'package:unisense/data/services/api_exception.dart';
import 'package:unisense/data/services/cache_store.dart';

import '../support/fakes.dart';
import '../support/fixtures.dart';

void main() {
  late Directory dir;
  late DateTime clock;
  late RecordingClient net;

  CacheStore newCache() =>
      CacheStore(directoryProvider: () async => dir, now: () => clock);

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('repo_test');
    clock = DateTime.utc(2026, 12, 15, 12);
    net = RecordingClient({
      '/api/v1/bolumler': (200, fixtureText('bolumler.json')),
      '/api/v1/bolum/bilgisayar-muhendisligi': (
        200,
        fixtureText('bolum_detay.json'),
      ),
      '/api/v1/bolum/yok-boyle-bolum': (404, fixtureText('bolum_404.json')),
      '/api/v1/ozet-kartlar': (200, fixtureText('ozet_kartlar.json')),
      '/api/v1/takvim': (200, fixtureText('takvim.json')),
    });
  });

  tearDown(() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  Future<RepositoryException> failureOf(Stream<Object?> s) async {
    try {
      await s.toList();
    } on RepositoryException catch (e) {
      return e;
    }
    fail('RepositoryException bekleniyordu');
  }

  group('BolumRepository', () {
    BolumRepository repo() =>
        BolumRepository(api: net.api(), cache: newCache());

    test(
      'katalog fikstürü modele çevrilir (Türkçe karakterler korunur)',
      () async {
        final catalog = await repo().watchCatalog().first;
        expect(catalog.total, 604);
        expect(catalog.items, hasLength(18));
        final first = catalog.items.first;
        expect(first.slug, 'abaza-dili-ve-edebiyati');
        expect(first.name, 'Abaza Dili ve Edebiyatı');
        expect(first.category, 'dil');
        expect(first.programCount, 1);
        expect(first.summary, startsWith('Bölüm nedir:'));
      },
    );

    test('detay: programlar, boş taban puan ve yıl', () async {
      final d = await repo().watchDetail('bilgisayar-muhendisligi').first;
      expect(d.name, 'Bilgisayar Mühendisliği');
      expect(d.dataYili, 2026);
      expect(d.programs, hasLength(30));
      expect(d.content, contains('Bölüm Nedir'));
      final scored = d.programs.first;
      expect(scored.universityName, 'KOÇ ÜNİVERSİTESİ (İSTANBUL)');
      expect(scored.baseScore, closeTo(544.75, 0.01));
      expect(scored.baseRank, 520);
      expect(scored.quota, 18);
      expect(d.programs.where((p) => p.baseScore == null), hasLength(4));
      expect(d.programs.last.baseRank, isNull);
    });

    test('404 → notFound', () async {
      final e = await failureOf(repo().watchDetail('yok-boyle-bolum'));
      expect(e.kind, FailureKind.notFound);
      expect(e.message, 'Bölüm rehberi bulunamadı');
    });

    test('500 → server', () async {
      final bad = RecordingClient({
        '/api/v1/bolumler': (500, '{"detail":"patladı"}'),
      });
      final r = BolumRepository(api: bad.api(), cache: newCache());
      expect((await failureOf(r.watchCatalog())).kind, FailureKind.server);
    });

    test('ağ hatası → network; zaman aşımı (408) → network', () async {
      net.failWith = http.ClientException('kopuk');
      expect(
        (await failureOf(repo().watchCatalog())).kind,
        FailureKind.network,
      );
      expect(
        RepositoryException.fromApi(const ApiException(408, 'zaman')).kind,
        FailureKind.network,
      );
    });

    test(
      'önbellek önce: ikinci okuma ağa gitmez; 7 gün sonra tazelenir',
      () async {
        await repo().watchCatalog().toList();
        expect(net.requests, ['/api/v1/bolumler']);
        clock = clock.add(const Duration(days: 6));
        await repo().watchCatalog().toList();
        expect(net.requests, hasLength(1), reason: 'TTL içinde ağ yok');
        clock = clock.add(const Duration(days: 1));
        final values = await repo().watchCatalog().toList();
        expect(net.requests, hasLength(2), reason: 'TTL dolunca tazele');
        expect(values, hasLength(2), reason: 'önce bayat, sonra taze');
      },
    );

    test('önbellek varken ağ hatası yutulur (bayat gösterilir)', () async {
      await repo().watchCatalog().toList();
      clock = clock.add(const Duration(days: 8));
      net.failWith = http.ClientException('kopuk');
      final values = await repo().watchCatalog().toList();
      expect(values, hasLength(1));
      expect(values.single.items, isNotEmpty);
    });

    test('şekli bozuk yanıt → server ve önbellekten silinir', () async {
      final bad = RecordingClient({'/api/v1/bolumler': (200, '[1,2]')});
      final r = BolumRepository(api: bad.api(), cache: newCache());
      expect((await failureOf(r.watchCatalog())).kind, FailureKind.server);
      // Bozuk değer kalıcı olmamalı: sonraki okuma yeniden ağa gider.
      expect(await newCache().read('bolumler'), isNull);
    });

    test('bilinmeyen alanlar yok sayılır', () async {
      final extra = RecordingClient({
        '/api/v1/bolumler': (
          200,
          '{"total":1,"yeni_alan":5,"items":[{"slug":"a","name":"A","x":1}]}',
        ),
      });
      final r = BolumRepository(api: extra.api(), cache: newCache());
      final c = await r.watchCatalog().first;
      expect(c.items.single.name, 'A');
      expect(c.items.single.programCount, 0);
    });
  });

  group('OzetRepository', () {
    OzetRepository repo() => OzetRepository(api: net.api(), cache: newCache());

    test('liste fikstürü: kartlar, örnekler, sık hatalar', () async {
      final list = await repo().watchList().first;
      expect(list.kartlar, hasLength(15));
      expect(list.notLine, isNotEmpty);
      final k = list.kartlar.first;
      expect(k.slug, 'carpanlara-ayirma-ozdeslikler');
      expect(k.ders, 'Matematik');
      expect(k.maddeler, isNotEmpty);
      expect(k.aciklama, isNotEmpty);
      expect(k.ornekler.first.cozum, isNotEmpty);
      expect(k.ornekler.first.cevap, isNotEmpty);
      expect(k.ilgili, isNotEmpty);
    });

    test('detay: slug ile kart ve ilgili başlık tablosu', () async {
      final d = await repo().watchDetail('uslu-sayilar').first;
      expect(d.kart.slug, 'uslu-sayilar');
      expect(d.titles['carpanlara-ayirma-ozdeslikler'], isNotNull);
      for (final s in d.kart.ilgili) {
        expect(d.titles.containsKey(s), isTrue, reason: s);
      }
    });

    test('listede olmayan slug → notFound', () async {
      final e = await failureOf(repo().watchDetail('olmayan-ozet'));
      expect(e.kind, FailureKind.notFound);
    });

    test('ağ hatası ≠ bulunamadı: network', () async {
      net.failWith = http.ClientException('kopuk');
      final e = await failureOf(repo().watchDetail('uslu-sayilar'));
      expect(e.kind, FailureKind.network);
    });

    test('bayat önbellekte slug yoksa tazelenen liste beklenir', () async {
      final cache = newCache();
      await cache.write('ozet-kartlar', {
        'kartlar': [
          {'slug': 'eski', 'baslik': 'Eski'},
        ],
      }, ttl: const Duration(days: 7));
      clock = clock.add(const Duration(days: 8));
      final r = OzetRepository(api: net.api(), cache: cache);
      final values = await r.watchDetail('uslu-sayilar').toList();
      expect(values, hasLength(1));
      expect(values.single.kart.slug, 'uslu-sayilar');
    });
  });

  group('TakvimRepository', () {
    TakvimRepository repo() =>
        TakvimRepository(api: net.api(), cache: newCache());

    test('fikstür: etkinlikler, bitiş ve kalan gün', () async {
      final t = await repo().watch().first;
      expect(t.yaklasan, hasLength(20));
      final e = t.yaklasan[1];
      expect(e.id, 'kpss-2026-2-tercih');
      expect(e.tarih, '2026-12-17');
      expect(e.bitis, '2026-12-24');
      expect(e.kalanGun, 2);
      expect(e.tahmini, isFalse);
      expect(t.yaklasan.first.bitis, isNull);
    });

    test('TTL 6 saat: 5 saatte ağ yok, 6 saatte tazelenir', () async {
      await repo().watch().toList();
      clock = clock.add(const Duration(hours: 5));
      await repo().watch().toList();
      expect(net.requests, hasLength(1));
      clock = clock.add(const Duration(hours: 1));
      await repo().watch().toList();
      expect(net.requests, hasLength(2));
    });

    test('503 tekrarlar sonra server hatası verir', () async {
      final bad = RecordingClient({'/api/v1/takvim': (503, '{"detail":"x"}')});
      final r = TakvimRepository(
        api: bad.api(maxRetries: 2),
        cache: newCache(),
      );
      expect((await failureOf(r.watch())).kind, FailureKind.server);
      expect(bad.requests, hasLength(3));
    });
  });
}
