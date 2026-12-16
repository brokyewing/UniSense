import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:unisense/data/repositories/bolum_repository.dart';
import 'package:unisense/data/repositories/cached_json.dart';
import 'package:unisense/data/repositories/ozet_repository.dart';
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
    dir = await Directory.systemTemp.createTemp('refresh_test');
    clock = DateTime.utc(2026, 12, 15, 12);
    net = RecordingClient({
      '/api/v1/ozet-kartlar': (200, fixtureText('ozet_kartlar.json')),
      '/api/v1/bolumler': (200, fixtureText('bolumler.json')),
    });
  });

  tearDown(() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  const eskiListe = {
    'kartlar': [
      {'slug': 'eski', 'baslik': 'Eski'},
    ],
  };

  group('özet: listede olmayan slug', () {
    test('taze önbellekte yoksa bir kez zorla tazelenir ve bulunur', () async {
      final cache = newCache();
      await cache.write(
        'ozet-kartlar',
        eskiListe,
        ttl: const Duration(days: 7),
      );
      final repo = OzetRepository(api: net.api(), cache: cache);
      final values = await repo.watchDetail('uslu-sayilar').toList();
      expect(values.single.kart.slug, 'uslu-sayilar');
      expect(net.requests, ['/api/v1/ozet-kartlar']);
      // Taze liste önbelleğe yazıldı.
      expect(await newCache().read('ozet-kartlar'), isA<Map>());
    });

    test('taze liste de içermiyorsa notFound (tek zorla tazeleme)', () async {
      final cache = newCache();
      await cache.write(
        'ozet-kartlar',
        eskiListe,
        ttl: const Duration(days: 7),
      );
      final repo = OzetRepository(api: net.api(), cache: cache);
      await expectLater(
        repo.watchDetail('hic-yok').toList(),
        throwsA(
          isA<RepositoryException>().having(
            (e) => e.kind,
            'kind',
            FailureKind.notFound,
          ),
        ),
      );
      expect(net.requests, hasLength(1));
    });

    test('çevrimdışı + önbellekte yok → network (bulunamadı değil)', () async {
      final cache = newCache();
      await cache.write(
        'ozet-kartlar',
        eskiListe,
        ttl: const Duration(days: 7),
      );
      net.failWith = http.ClientException('kopuk');
      final repo = OzetRepository(api: net.api(), cache: cache);
      await expectLater(
        repo.watchDetail('uslu-sayilar').toList(),
        throwsA(
          isA<RepositoryException>().having(
            (e) => e.kind,
            'kind',
            FailureKind.network,
          ),
        ),
      );
    });

    test('bayat önbellek + çevrimdışı + yok → network', () async {
      final cache = newCache();
      await cache.write(
        'ozet-kartlar',
        eskiListe,
        ttl: const Duration(days: 7),
      );
      clock = clock.add(const Duration(days: 30));
      net.failWith = http.ClientException('kopuk');
      final repo = OzetRepository(api: net.api(), cache: cache);
      await expectLater(
        repo.watchDetail('uslu-sayilar').toList(),
        throwsA(
          isA<RepositoryException>().having(
            (e) => e.kind,
            'kind',
            FailureKind.network,
          ),
        ),
      );
    });
  });

  group('çözümlenemeyen önbellek ıska sayılır', () {
    test('taze ama bozuk şekilli değer: silinir, ağdan alınır', () async {
      final cache = newCache();
      await cache.write('bolumler', {'items': 5}, ttl: const Duration(days: 7));
      final repo = BolumRepository(api: net.api(), cache: cache);
      final values = await repo.watchCatalog().toList();
      expect(values, hasLength(1), reason: 'bozuk değer yayımlanmaz');
      expect(values.single.items, hasLength(18));
      expect(net.requests, ['/api/v1/bolumler']);
      // Önbellekte artık geçerli değer var: ikinci okuma ağa gitmez.
      await BolumRepository(
        api: net.api(),
        cache: newCache(),
      ).watchCatalog().toList();
      expect(net.requests, hasLength(1));
    });

    test('bozuk önbellek + çevrimdışı → network hatası', () async {
      final cache = newCache();
      await cache.write('bolumler', [1, 2], ttl: const Duration(days: 7));
      net.failWith = http.ClientException('kopuk');
      final repo = BolumRepository(api: net.api(), cache: cache);
      await expectLater(
        repo.watchCatalog().toList(),
        throwsA(
          isA<RepositoryException>().having(
            (e) => e.kind,
            'kind',
            FailureKind.network,
          ),
        ),
      );
    });
  });
}
