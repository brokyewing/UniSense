import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/models/takvim.dart';
import 'package:unisense/data/repositories/takvim_repository.dart';
import 'package:unisense/ui/bolum/view_models/bolum_view_models.dart';
import 'package:unisense/ui/core/content_view_model.dart';
import 'package:unisense/ui/ozet/view_models/ozet_view_models.dart';
import 'package:unisense/ui/takvim/view_models/takvim_view_model.dart';

import '../support/fakes.dart';

Future<void> _settle() => Future<void>.delayed(Duration.zero);

class _EmptyTakvim extends FakeTakvimRepository {
  @override
  Stream<TakvimData> watch() => Stream.value(const TakvimData());
}

void main() {
  group('BolumCatalogViewModel', () {
    late BolumCatalogViewModel vm;

    setUp(() async {
      vm = BolumCatalogViewModel(FakeBolumRepository());
      await _settle();
    });
    tearDown(() => vm.dispose());

    test('yüklenince hazır; gruplar etiketli, "Diğer" en sonda', () {
      expect(vm.contentReady, isTrue);
      final labels = vm.groups.map((g) => g.label).toList();
      expect(labels.last, 'Diğer');
      expect(labels, contains('Mühendislik'));
      expect(labels, contains('Sosyal / Hukuk'));
      // Türkçe sıralama: İ, S'den önce gelir.
      expect(
        labels.indexOf('İktisat / İdari') < labels.indexOf('Sosyal / Hukuk'),
        isTrue,
      );
      expect(
        vm.groups.fold<int>(0, (n, g) => n + g.items.length),
        vm.data!.items.length,
      );
    });

    test('arama Türkçe büyük/küçük harfe duyarsız (İ → i)', () {
      vm.query = 'EDEBİYAT';
      expect(
        vm.filtered.map((b) => b.slug),
        contains('abaza-dili-ve-edebiyati'),
      );
      vm.query = 'zzz-yok';
      expect(vm.filtered, isEmpty);
      expect(vm.groups, isEmpty);
      vm.query = '';
      expect(vm.filtered, hasLength(18));
    });

    test('arama bildirim yapar', () {
      var n = 0;
      vm.addListener(() => n++);
      vm.query = 'abaza';
      vm.query = 'abaza'; // aynı değer: bildirim yok
      expect(n, 1);
    });
  });

  group('BolumDetailViewModel', () {
    test('slug ile yüklenir; şehir ve tür süzgeci', () async {
      final vm = BolumDetailViewModel(
        FakeBolumRepository(),
        slug: 'bilgisayar-muhendisligi',
      );
      addTearDown(vm.dispose);
      expect(vm.contentReady, isFalse);
      await _settle();
      expect(vm.contentReady, isTrue);
      expect(vm.programs, hasLength(30));
      expect(vm.scoredCount, 26);

      vm.city = 'istanbul'; // veri: İSTANBUL
      expect(vm.programs, isNotEmpty);
      expect(vm.programs.every((p) => p.city.contains('İSTANBUL')), isTrue);

      vm.type = 'VAKIF';
      expect(vm.programs.every((p) => p.universityType == 'VAKIF'), isTrue);
      vm.type = 'DEVLET';
      expect(vm.programs.every((p) => p.universityType == 'DEVLET'), isTrue);

      vm.city = 'yok-sehir';
      expect(vm.programs, isEmpty);
    });

    test('404 → notFound ve hazır değil', () async {
      final vm = BolumDetailViewModel(
        FakeBolumRepository(Behavior.notFound),
        slug: 'yok',
      );
      addTearDown(vm.dispose);
      await _settle();
      expect(vm.status, ContentStatus.notFound);
      expect(vm.contentReady, isFalse);
    });
  });

  group('Ozet ViewModelleri', () {
    test('liste: ders filtresi ve gruplama', () async {
      final vm = OzetListViewModel(FakeOzetRepository());
      addTearDown(vm.dispose);
      await _settle();
      expect(vm.contentReady, isTrue);
      expect(vm.dersler, ['Matematik', 'Geometri', 'Fizik', 'Kimya']);
      expect(vm.groups.map((g) => g.ders), vm.dersler);
      vm.ders = 'Fizik';
      expect(vm.groups, hasLength(1));
      expect(vm.groups.single.kartlar, hasLength(2));
      vm.ders = null;
      expect(vm.groups, hasLength(4));
    });

    test('detay: slug değişince önceki özet hazır sayılmaz', () async {
      final vm = OzetDetailViewModel(
        FakeOzetRepository(),
        slug: 'uslu-sayilar',
      );
      addTearDown(vm.dispose);
      await _settle();
      expect(vm.contentReady, isTrue);
      expect(vm.data!.kart.slug, 'uslu-sayilar');

      vm.load('logaritma');
      expect(vm.contentReady, isFalse);
      expect(vm.data, isNull);
      await _settle();
      expect(vm.contentReady, isTrue);
      expect(vm.data!.kart.slug, 'logaritma');
    });

    test('detay: listede olmayan slug → notFound', () async {
      final vm = OzetDetailViewModel(FakeOzetRepository(), slug: 'yok');
      addTearDown(vm.dispose);
      await _settle();
      expect(vm.status, ContentStatus.notFound);
      expect(vm.contentReady, isFalse);
    });
  });

  group('TakvimViewModel', () {
    test('etkinlik varsa hazır', () async {
      final vm = TakvimViewModel(
        FakeTakvimRepository(),
        clock: () => DateTime(2026, 12, 15, 12),
      );
      addTearDown(vm.dispose);
      expect(vm.contentReady, isFalse);
      await _settle();
      expect(vm.events, hasLength(20));
      expect(vm.contentReady, isTrue);
    });

    test(
      'içerik yüklü ama etkinlik yoksa hazır değil (web ile aynı)',
      () async {
        final TakvimRepository repo = _EmptyTakvim();
        final vm = TakvimViewModel(repo);
        addTearDown(vm.dispose);
        await _settle();
        expect(vm.status, ContentStatus.content);
        expect(vm.contentReady, isFalse);
      },
    );

    test('hata durumunda hazır değil', () async {
      final vm = TakvimViewModel(FakeTakvimRepository(Behavior.server));
      addTearDown(vm.dispose);
      await _settle();
      expect(vm.status, ContentStatus.error);
      expect(vm.contentReady, isFalse);
    });
  });
}
