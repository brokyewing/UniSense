import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/ui/bolum/widgets/bolum_catalog_screen.dart';
import 'package:unisense/ui/bolum/widgets/bolum_detail_screen.dart';
import 'package:unisense/ui/core/not_found_screen.dart';
import 'package:unisense/ui/core/placeholder_screen.dart';
import 'package:unisense/ui/ozet/widgets/ozet_detail_screen.dart';
import 'package:unisense/ui/ozet/widgets/ozet_list_screen.dart';
import 'package:unisense/ui/takvim/widgets/takvim_screen.dart';

import '../support/fakes.dart';
import '../support/pump_app.dart';

void main() {
  // Rota tablosu: yol → ekran türü (+ varsa slug). Ana sayfa yer tutucudur.
  final table = <String, (Type, String?)>{
    '/': (PlaceholderScreen, null),
    '/bolum': (BolumCatalogScreen, null),
    '/bolum/tip': (BolumDetailScreen, 'tip'),
    '/ozetler': (OzetListScreen, null),
    '/ozet/yks-ozeti': (OzetDetailScreen, 'yks-ozeti'),
    '/takvim': (TakvimScreen, null),
  };

  for (final entry in table.entries) {
    testWidgets('${entry.key} → ${entry.value.$1}', (tester) async {
      await AppHarness(
        bolum: Behavior.loading,
        ozet: Behavior.loading,
        takvim: Behavior.loading,
      ).pump(tester, entry.key);
      expect(find.byType(entry.value.$1), findsOneWidget);
      final slug = entry.value.$2;
      if (slug != null) {
        final screen = tester.widget(find.byType(entry.value.$1));
        expect(
          screen is BolumDetailScreen
              ? screen.slug
              : (screen as OzetDetailScreen).slug,
          slug,
        );
      }
      expect(find.byType(NavigationBar), findsOneWidget);
    });
  }

  testWidgets('bilinmeyen yol "bulunamadı" ekranını açar', (tester) async {
    await AppHarness().pump(tester, '/yok/boyle/bir/yer');
    expect(find.byType(NotFoundScreen), findsOneWidget);
    expect(find.text('Sayfa bulunamadı'), findsOneWidget);
  });

  testWidgets('alt gezinme dört sekme arasında geçiş yapar', (tester) async {
    await AppHarness().pump(tester, '/');
    final expected = <String, Type>{
      'Bölümler': BolumCatalogScreen,
      'Özetler': OzetListScreen,
      'Takvim': TakvimScreen,
      'Ana sayfa': PlaceholderScreen,
    };
    for (final entry in expected.entries) {
      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text(entry.key),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.byType(entry.value), findsOneWidget, reason: entry.key);
    }
  });

  group('gezinme: detaylar push ile açılır, geri tuşu çalışır', () {
    testWidgets('katalog → detay → geri → katalog', (tester) async {
      final app = AppHarness();
      await app.pump(tester, '/bolum');
      await tester.tap(find.text('Abaza Dili ve Edebiyatı'));
      await tester.pumpAndSettle();
      expect(find.byType(BolumDetailScreen), findsOneWidget);
      expect(
        tester.widget<BolumDetailScreen>(find.byType(BolumDetailScreen)).slug,
        'abaza-dili-ve-edebiyati',
      );
      expect(app.router.canPop(), isTrue);

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(BolumDetailScreen), findsNothing);
      expect(find.byType(BolumCatalogScreen), findsOneWidget);
    });

    testWidgets('özet listesi → detay → ilgili özet → geri → geri', (
      tester,
    ) async {
      final app = AppHarness();
      await app.pump(tester, '/ozetler');
      await tester.tap(find.text('Üslü Sayılar Kuralları'));
      await tester.pumpAndSettle();
      expect(_slug(tester), 'uslu-sayilar');

      final related = find.descendant(
        of: find.byType(ListTile),
        matching: find.text('Çarpanlara Ayırma ve Özdeşlikler'),
      );
      await tester.scrollUntilVisible(related, 400);
      await tester.tap(related);
      await tester.pumpAndSettle();
      expect(_slug(tester), 'carpanlara-ayirma-ozdeslikler');

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(_slug(tester), 'uslu-sayilar');

      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.byType(OzetDetailScreen), findsNothing);
      expect(find.byType(OzetListScreen), findsOneWidget);
    });
  });
}

String _slug(WidgetTester tester) =>
    tester.widget<OzetDetailScreen>(find.byType(OzetDetailScreen)).slug;
