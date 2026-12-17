import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/models/takvim.dart';
import 'package:unisense/ui/core/content_states.dart';
import 'package:unisense/ui/core/content_view_model.dart';
import 'package:unisense/ui/takvim/view_models/takvim_view_model.dart';

import '../support/fakes.dart';
import '../support/fixtures.dart';
import '../support/pump_app.dart';

TakvimEvent ev(String id, String tarih, [String? bitis]) =>
    TakvimEvent(id: id, tarih: tarih, bitis: bitis, kalanGun: 999);

Future<void> _settle() => Future<void>.delayed(Duration.zero);

void main() {
  final now = DateTime(2026, 12, 18, 23, 30); // gün sonu: yerel tarih 18.12

  group('upcomingItems (yerel tarihle kalan gün)', () {
    test('kalan gün sunucu değerinden değil yerel tarihten', () {
      final items = upcomingItems([ev('a', '2026-12-20')], now);
      expect(items.single.kalanGun, 2); // sunucu 999 demişti
      expect(items.single.devam, isFalse);
    });

    test('bugünkü etkinlik: kalan 0, devam değil', () {
      final items = upcomingItems([ev('a', '2026-12-18')], now);
      expect(items.single.kalanGun, 0);
      expect(items.single.devam, isFalse);
    });

    test('başlamış ama bitmemiş: devam, kalan 0; bitiş günü de devam', () {
      final items = upcomingItems([
        ev('a', '2026-12-17', '2026-12-24'),
        ev('b', '2026-12-10', '2026-12-18'),
      ], now);
      expect(items.map((i) => i.devam), [true, true]);
      expect(items.map((i) => i.kalanGun), [0, 0]);
    });

    test('geçmiş etkinlikler elenir (bitişi geçmiş olan dahil)', () {
      final items = upcomingItems([
        ev('a', '2026-12-17'),
        ev('b', '2026-12-10', '2026-12-17'),
        ev('c', '2026-12-19'),
      ], now);
      expect(items.map((i) => i.event.id), ['c']);
    });

    test('kalan güne göre artan; eşitlikte özgün sıra', () {
      final items = upcomingItems([
        ev('uzak', '2027-01-30'),
        ev('x', '2026-12-25'),
        ev('y', '2026-12-25'),
        ev('devam', '2026-12-01', '2026-12-31'),
      ], now);
      expect(items.map((i) => i.event.id), ['devam', 'x', 'y', 'uzak']);
    });

    test('geçersiz tarih atlanır', () {
      expect(upcomingItems([ev('a', 'yarın')], now), isEmpty);
    });
  });

  group('TakvimViewModel', () {
    test(
      '3 gün eski fikstür 18.12\'de: eskimiş kalan_gun kullanılmaz',
      () async {
        final vm = TakvimViewModel(FakeTakvimRepository(), clock: () => now);
        addTearDown(vm.dispose);
        await _settle();
        final byId = {for (final i in vm.events) i.event.id: i};
        // 17.12'de başlayan tercih dönemi (17-24 Aralık): devam ediyor.
        expect(byId['kpss-2026-2-tercih']!.devam, isTrue);
        // 17.12 tek günlük sonuç: geçmişte, gösterilmez.
        expect(byId.containsKey('ales3-sonuc'), isFalse);
        // Sunucu 15.12'de 29 demişti (13 Ocak): 18.12'de 26.
        expect(fixtureText('takvim.json'), contains('"kalan_gun": 29'));
        expect(byId['msu-2027-basvuru']!.kalanGun, 26);
      },
    );

    test('hepsi geçmişteyse içerik hazır sayılmaz', () async {
      final vm = TakvimViewModel(
        FakeTakvimRepository(),
        clock: () => DateTime(2031),
      );
      addTearDown(vm.dispose);
      await _settle();
      expect(vm.status, ContentStatus.content);
      expect(vm.events, isEmpty);
      expect(vm.contentReady, isFalse);
    });

    test('gün değişince aynı veriden yeniden hesaplanır', () async {
      var clock = DateTime(2026, 12, 15, 12);
      final vm = TakvimViewModel(FakeTakvimRepository(), clock: () => clock);
      addTearDown(vm.dispose);
      await _settle();
      final before = vm.events.firstWhere(
        (i) => i.event.id == 'yks-2027-basvuru',
      );
      clock = DateTime(2026, 12, 16, 0, 1);
      final after = vm.events.firstWhere(
        (i) => i.event.id == 'yks-2027-basvuru',
      );
      expect(after.kalanGun, before.kalanGun - 1);
    });
  });

  group('ekran', () {
    testWidgets('yerel hesap: "Devam ediyor" ve geçmiş etkinlik yok', (
      tester,
    ) async {
      final app = AppHarness()..now = now;
      await app.pump(tester, '/takvim');
      expect(find.text('Devam ediyor'), findsWidgets);
      expect(find.text('26 gün'), findsOneWidget);
      expect(find.textContaining('ALES/3 sonuçları'), findsNothing);
    });

    testWidgets('ön plana dönünce tazelenir ve günler yeniden hesaplanır', (
      tester,
    ) async {
      final app = AppHarness();
      await app.pump(tester, '/takvim');
      expect(app.takvim.calls, 1);
      expect(find.text('29 gün'), findsOneWidget);

      app.now = DateTime(2026, 12, 18, 9);
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.pump();
      expect(app.takvim.calls, 2);
      expect(find.text('26 gün'), findsOneWidget);
      expect(find.text('29 gün'), findsNothing);
    });

    // IE-028-R2 MINOR: tazeleme içeriği korur; liste iskelete dönmez.
    testWidgets('tazeleme sürerken liste yerinde kalır (iskelet yok)', (
      tester,
    ) async {
      final app = AppHarness();
      await app.pump(tester, '/takvim');
      expect(find.text('29 gün'), findsOneWidget);

      // Tazeleme akışı hiç yayımlamasın (ağ yavaş): içerik yine de kalmalı.
      app.takvim.behavior = Behavior.loading;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.pump();
      expect(app.takvim.calls, 2);
      expect(find.text('29 gün'), findsOneWidget);
      expect(find.byType(LoadingSkeleton), findsNothing);
    });

    testWidgets('tazeleme hatası listeyi bozmaz', (tester) async {
      final app = AppHarness();
      await app.pump(tester, '/takvim');
      app.takvim.behavior = Behavior.network;
      tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
      await tester.pump();
      await tester.pump();
      expect(app.takvim.calls, 2);
      expect(find.text('29 gün'), findsOneWidget);
      expect(find.byType(ErrorState), findsNothing);
    });

    // IE-028-R2 NIT: ön plandayken gün değişirse takvim yeniden çizilir.
    testWidgets('ön plandayken gece yarısı günler yeniden hesaplanır', (
      tester,
    ) async {
      final app = AppHarness(); // saat: 15.12 12:00 → gece yarısına 12 sa
      await app.pump(tester, '/takvim');
      expect(find.text('29 gün'), findsOneWidget);

      app.now = DateTime(2026, 12, 16, 0, 1);
      await tester.pump(const Duration(hours: 11, minutes: 59));
      expect(find.text('29 gün'), findsOneWidget, reason: 'gece yarısı değil');

      await tester.pump(const Duration(minutes: 1, seconds: 1));
      expect(find.text('28 gün'), findsOneWidget);
      expect(find.text('29 gün'), findsNothing);
      expect(app.takvim.calls, 1, reason: 'yalnız yeniden çizim, ağ yok');
    });

    testWidgets('başka sekmedeyken gün değişir; sekmeye dönüşte güncel', (
      tester,
    ) async {
      final app = AppHarness();
      await app.pump(tester, '/takvim');
      expect(find.text('29 gün'), findsOneWidget);

      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text('Özetler'),
        ),
      );
      await tester.pumpAndSettle();
      app.now = DateTime(2026, 12, 16, 0, 1);
      await tester.pump(const Duration(hours: 12, minutes: 1));

      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text('Takvim'),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('28 gün'), findsOneWidget);
      expect(find.text('29 gün'), findsNothing);
    });
  });
}
