import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/repositories/cached_json.dart';
import 'package:unisense/ui/core/content_view_model.dart';

/// Anahtar başına denetlenebilir akışlar.
class _Source {
  final calls = <String>[];
  final controllers = <StreamController<String>>[];

  Stream<String> call(String key) {
    calls.add(key);
    final c = StreamController<String>();
    controllers.add(c);
    return c.stream;
  }

  StreamController<String> get last => controllers.last;
}

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  late _Source source;
  late ContentViewModel<String> vm;

  setUp(() {
    source = _Source();
    vm = ContentViewModel<String>(source.call);
  });

  tearDown(() => vm.dispose());

  group('durum geçişleri ve contentReady', () {
    test('yüklemeden önce ve yüklenirken hazır değil', () async {
      expect(vm.status, ContentStatus.loading);
      expect(vm.contentReady, isFalse);
      vm.load('a');
      expect(vm.status, ContentStatus.loading);
      expect(vm.contentReady, isFalse);
      expect(vm.data, isNull);
    });

    test('içerik gelince content ve contentReady true', () async {
      vm.load('a');
      source.last.add('A içeriği');
      await _settle();
      expect(vm.status, ContentStatus.content);
      expect(vm.contentReady, isTrue);
      expect(vm.data, 'A içeriği');
    });

    test('ağ ve sunucu hatası: error, hazır değil', () async {
      for (final kind in [FailureKind.network, FailureKind.server]) {
        vm.load('k-${kind.name}');
        source.last.addError(RepositoryException(kind));
        await _settle();
        expect(vm.status, ContentStatus.error, reason: '$kind');
        expect(vm.failure, kind);
        expect(vm.contentReady, isFalse);
        expect(vm.data, isNull);
      }
    });

    test('404: notFound, hazır değil, hata türü yok', () async {
      vm.load('a');
      source.last.addError(const RepositoryException(FailureKind.notFound));
      await _settle();
      expect(vm.status, ContentStatus.notFound);
      expect(vm.contentReady, isFalse);
      expect(vm.failure, isNull);
    });

    test('bilinmeyen istisna sunucu hatası sayılır', () async {
      vm.load('a');
      source.last.addError(StateError('beklenmeyen'));
      await _settle();
      expect(vm.status, ContentStatus.error);
      expect(vm.failure, FailureKind.server);
    });

    test('retry: yükleniyor → yeni sonuç', () async {
      vm.load('a');
      source.last.addError(const RepositoryException(FailureKind.network));
      await _settle();
      expect(vm.status, ContentStatus.error);

      vm.retry();
      expect(vm.status, ContentStatus.loading);
      expect(vm.contentReady, isFalse);
      expect(source.calls, ['a', 'a']);
      source.last.add('düzeldi');
      await _settle();
      expect(vm.status, ContentStatus.content);
      expect(vm.data, 'düzeldi');
    });

    test('önbellek sonra taze: veri güncellenir, hazır kalır', () async {
      vm.load('a');
      source.last.add('önbellek');
      await _settle();
      source.last.add('taze');
      await _settle();
      expect(vm.data, 'taze');
      expect(vm.contentReady, isTrue);
    });

    test('içerik gösterilirken tazeleme hatası içeriği bozmaz', () async {
      vm.load('a');
      source.last.add('önbellek');
      await _settle();
      source.last.addError(const RepositoryException(FailureKind.network));
      await _settle();
      expect(vm.status, ContentStatus.content);
      expect(vm.data, 'önbellek');
    });

    test('aynı anahtar yeniden yüklenmez', () async {
      vm.load('a');
      vm.load('a');
      expect(source.calls, ['a']);
    });
  });

  // Reklam kapısı (contentReady) tazelemeye dayanır: tazeleme iskelete dönmez.
  group('refresh: içeriği korur (iskelete dönmez)', () {
    test('tazeleme sürerken contentReady true, içerik yerinde', () async {
      vm.load('a');
      source.last.add('A içeriği');
      await _settle();
      expect(vm.contentReady, isTrue);

      var loadingSeen = false;
      vm.addListener(() {
        if (vm.status == ContentStatus.loading || !vm.contentReady) {
          loadingSeen = true;
        }
      });

      vm.refresh(); // yeni akış açıldı, henüz hiçbir şey yayımlamadı
      expect(source.calls, ['a', 'a']);
      expect(vm.status, ContentStatus.content);
      expect(vm.contentReady, isTrue);
      expect(vm.data, 'A içeriği');
      expect(loadingSeen, isFalse, reason: 'hiçbir anda iskelet/hazır değil yok');

      source.last.add('A taze');
      await _settle();
      expect(vm.data, 'A taze');
      expect(vm.contentReady, isTrue);
      expect(loadingSeen, isFalse);
    });

    test('tazeleme hatası: içerik ve hazır sinyali bozulmaz', () async {
      vm.load('a');
      source.last.add('A içeriği');
      await _settle();
      vm.refresh();
      source.last.addError(const RepositoryException(FailureKind.network));
      await _settle();
      expect(vm.status, ContentStatus.content);
      expect(vm.contentReady, isTrue);
      expect(vm.data, 'A içeriği');
    });

    test('retry ise (hata ekranından) iskelete döner — refresh\'ten farklı', () async {
      vm.load('a');
      source.last.add('A içeriği');
      await _settle();
      vm.retry();
      expect(vm.status, ContentStatus.loading);
      expect(vm.contentReady, isFalse);
    });
  });

  group('slug değişimi', () {
    test(
      'yeni slug yüklenirken bayat içerik ve hazır sinyali kalmaz',
      () async {
        vm.load('a');
        source.last.add('A içeriği');
        await _settle();
        expect(vm.contentReady, isTrue);

        vm.load('b');
        // B sonucu henüz gelmedi: A'nın içeriği B için gösterilmemeli.
        expect(vm.key, 'b');
        expect(vm.status, ContentStatus.loading);
        expect(vm.contentReady, isFalse);
        expect(vm.data, isNull);

        source.last.add('B içeriği');
        await _settle();
        expect(vm.contentReady, isTrue);
        expect(vm.data, 'B içeriği');
      },
    );

    test('eski slug\'ın geç yanıtı yeni slug\'ı bozmaz', () async {
      vm.load('a');
      final a = source.last;
      vm.load('b');
      source.last.add('B içeriği');
      await _settle();
      // A'nın aboneliği iptal edildi; geç gelen değer/hata yok sayılır.
      a.add('A geç içerik');
      a.addError(const RepositoryException(FailureKind.server));
      await _settle();
      expect(vm.key, 'b');
      expect(vm.status, ContentStatus.content);
      expect(vm.data, 'B içeriği');
    });

    test('eski slug içerikteyken yeni slug hata verirse hazır değil', () async {
      vm.load('a');
      source.last.add('A içeriği');
      await _settle();
      vm.load('b');
      source.last.addError(const RepositoryException(FailureKind.notFound));
      await _settle();
      expect(vm.status, ContentStatus.notFound);
      expect(vm.contentReady, isFalse);
      expect(vm.data, isNull);
    });

    test('a → b → a: geri dönüşte A yeniden yüklenir, B sızmaz', () async {
      vm.load('a');
      source.last.add('A1');
      await _settle();
      vm.load('b');
      source.last.add('B1');
      await _settle();
      vm.load('a');
      expect(vm.status, ContentStatus.loading);
      expect(vm.contentReady, isFalse);
      source.last.add('A2');
      await _settle();
      expect(vm.data, 'A2');
    });
  });

  test('dispose sonrası gelen olay bildirim yapmaz / hata atmaz', () async {
    vm.load('a');
    var notified = 0;
    vm.addListener(() => notified++);
    final c = source.last;
    vm.dispose();
    c.add('geç');
    await _settle();
    expect(notified, 0);
    // tearDown ikinci dispose'u yapmasın diye yeni bir örnek ata.
    vm = ContentViewModel<String>(source.call);
  });
}
