import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/services/cache_store.dart';

void main() {
  late Directory dir;
  late DateTime clock;

  CacheStore newStore() =>
      CacheStore(directoryProvider: () async => dir, now: () => clock);

  setUp(() async {
    dir = await Directory.systemTemp.createTemp('cache_store_test');
    clock = DateTime.utc(2026, 12, 15, 12);
  });

  tearDown(() async {
    if (await dir.exists()) await dir.delete(recursive: true);
  });

  test('yazılan değer TTL içinde okunur', () async {
    final store = newStore();
    await store.write('k', {'a': 1}, ttl: const Duration(hours: 6));
    expect(await store.read('k'), {'a': 1});
  });

  test('TTL dolunca read null, readStale değeri verir', () async {
    final store = newStore();
    await store.write('k', [1, 2], ttl: const Duration(hours: 6));
    clock = clock.add(const Duration(hours: 6));
    expect(await store.read('k'), isNull);
    expect(await store.readStale('k'), [1, 2]);
  });

  test('disk kalıcıdır: yeni örnek aynı değeri okur', () async {
    await newStore().write('bölüm/ı', {
      'ad': 'Tıp',
    }, ttl: const Duration(days: 7));
    expect(await newStore().read('bölüm/ı'), {'ad': 'Tıp'});
  });

  test('bozuk disk dosyası null döner', () async {
    await File('${dir.path}/bozuk.json').writeAsString('{yarım');
    expect(await newStore().read('bozuk'), isNull);
  });

  test('şekli yanlış dosya ıska sayılır ve silinir', () async {
    for (final bad in [
      '{"v":1}',
      '[]',
      '"x"',
      '{"exp":5}',
      '{"v":1,"exp":"x"}',
    ]) {
      final file = File('${dir.path}/sekil.json');
      await file.writeAsString(bad);
      expect(await newStore().read('sekil'), isNull, reason: bad);
      expect(await file.exists(), isFalse, reason: bad);
    }
  });

  test('eşzamanlı yazımlar (büyük/küçük yük karışık) diski bozmaz; '
      'son yazım kazanır, .tmp kalmaz', () async {
    // Büyük yük yazımı uzun sürer; kuyruk yoksa sonradan başlayan küçük
    // yazım önce biter ve ortak .tmp dosyası/yeniden adlandırma çakışır.
    final big = List.filled(200000, 'x').join();
    for (var round = 0; round < 40; round++) {
      final store = newStore();
      final last = round.isEven ? {'r': round, 'v': 'küçük'} : null;
      await Future.wait([
        for (var i = 0; i < 6; i++)
          store.write('k', {
            'r': round,
            'v': i.isEven ? big : 'küçük',
            'i': i,
          }, ttl: const Duration(hours: 1)),
        if (last != null) store.write('k', last, ttl: const Duration(hours: 1)),
      ]);
      final expected = last ?? {'r': round, 'v': 'küçük', 'i': 5};
      expect(await newStore().read('k'), expected, reason: 'tur $round');
      final leftovers = dir.listSync().where((e) => e.path.endsWith('.tmp'));
      expect(leftovers, isEmpty, reason: 'tur $round');
    }
  });

  test('disk okuması sürerken gelen yazım kazanır (bellek eski değerle '
      'ezilmez)', () async {
    await newStore().write('k', 'old', ttl: const Duration(hours: 1));
    final gate = Completer<void>();
    final store = CacheStore(
      directoryProvider: () async {
        await gate.future;
        return dir;
      },
      now: () => clock,
    );
    final reading = store.read('k');
    await Future<void>.delayed(Duration.zero); // okuma diske yöneldi
    final writing = store.write('k', 'new', ttl: const Duration(hours: 1));
    gate.complete();
    await Future.wait([reading, writing]);
    expect(await store.read('k'), 'new');
    expect(await newStore().read('k'), 'new');
  });

  test('disk okuması sürerken gelen silme okumayı geçersiz kılar', () async {
    await newStore().write('k', 'old', ttl: const Duration(hours: 1));
    final gate = Completer<void>();
    final store = CacheStore(
      directoryProvider: () async {
        await gate.future;
        return dir;
      },
      now: () => clock,
    );
    final reading = store.read('k');
    await Future<void>.delayed(Duration.zero);
    final removing = store.remove('k');
    gate.complete();
    await Future.wait([reading, removing]);
    expect(await store.read('k'), isNull);
  });

  test('remove bellekten ve diskten siler', () async {
    final store = newStore();
    await store.write('k', 1, ttl: const Duration(hours: 1));
    await store.remove('k');
    expect(await store.read('k'), isNull);
    expect(await newStore().read('k'), isNull);
  });

  group('cacheThenRefresh', () {
    test('önbellek yoksa yalnız taze değer yayımlanır', () async {
      final store = newStore();
      final values = await store
          .cacheThenRefresh(
            'k',
            fetch: () async => 'taze',
            ttl: const Duration(hours: 1),
          )
          .toList();
      expect(values, ['taze']);
      expect(await store.read('k'), 'taze');
    });

    test('bayat önbellek önce gösterilir, sonra tazelenir', () async {
      final store = newStore();
      await store.write('k', 'eski', ttl: const Duration(hours: 1));
      clock = clock.add(const Duration(hours: 2));
      final values = await store
          .cacheThenRefresh(
            'k',
            fetch: () async => 'yeni',
            ttl: const Duration(hours: 1),
          )
          .toList();
      expect(values, ['eski', 'yeni']);
    });

    test('taze önbellekte ağ çağrılmaz', () async {
      final store = newStore();
      await store.write('k', 'tamam', ttl: const Duration(hours: 1));
      var fetches = 0;
      final values = await store
          .cacheThenRefresh(
            'k',
            fetch: () async {
              fetches++;
              return 'x';
            },
            ttl: const Duration(hours: 1),
          )
          .toList();
      expect(values, ['tamam']);
      expect(fetches, 0);
    });

    test('tazeleme başarısızsa bayat değer korunur, hata yutulur', () async {
      final store = newStore();
      await store.write('k', 'eski', ttl: const Duration(hours: 1));
      clock = clock.add(const Duration(hours: 2));
      final values = await store
          .cacheThenRefresh(
            'k',
            fetch: () async {
              throw const SocketException('çevrimdışı');
            },
            ttl: const Duration(hours: 1),
          )
          .toList();
      expect(values, ['eski']);
    });

    test('önbellek yokken tazeleme hatası iletilir', () async {
      final store = newStore();
      await expectLater(
        store
            .cacheThenRefresh(
              'k',
              fetch: () async {
                throw const SocketException('çevrimdışı');
              },
              ttl: const Duration(hours: 1),
            )
            .toList(),
        throwsA(isA<SocketException>()),
      );
    });
  });
}
