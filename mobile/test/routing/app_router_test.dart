import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:unisense/routing/app_router.dart';
import 'package:unisense/ui/core/app_theme.dart';
import 'package:unisense/ui/core/not_found_screen.dart';
import 'package:unisense/ui/core/placeholder_screen.dart';

Future<GoRouter> _pump(WidgetTester tester, String location) async {
  final router = buildRouter(initialLocation: location);
  addTearDown(router.dispose);
  await tester.pumpWidget(
    MaterialApp.router(theme: buildDarkTheme(), routerConfig: router),
  );
  await tester.pumpAndSettle();
  return router;
}

String _screenTitle(WidgetTester tester) =>
    tester.widget<PlaceholderScreen>(find.byType(PlaceholderScreen)).title;

void main() {
  const table = <String, (String, String?)>{
    '/': ('Ana sayfa', null),
    '/bolum': ('Bölümler', null),
    '/bolum/tip': ('Bölüm detayı', 'tip'),
    '/ozetler': ('Özetler', null),
    '/ozet/yks-ozeti': ('Özet detayı', 'yks-ozeti'),
    '/takvim': ('Takvim', null),
  };

  for (final entry in table.entries) {
    testWidgets('${entry.key} → ${entry.value.$1}', (tester) async {
      await _pump(tester, entry.key);
      expect(_screenTitle(tester), entry.value.$1);
      if (entry.value.$2 != null) {
        expect(find.text(entry.value.$2!), findsOneWidget);
      }
      expect(find.byType(NavigationBar), findsOneWidget);
    });
  }

  testWidgets('bilinmeyen yol "bulunamadı" ekranını açar', (tester) async {
    await _pump(tester, '/yok/boyle/bir/yer');
    expect(find.byType(NotFoundScreen), findsOneWidget);
    expect(find.text('Sayfa bulunamadı'), findsOneWidget);
  });

  testWidgets('alt gezinme dört sekme arasında geçiş yapar', (tester) async {
    await _pump(tester, '/');
    for (final entry in {
      'Bölümler': 'Bölümler',
      'Özetler': 'Özetler',
      'Takvim': 'Takvim',
      'Ana sayfa': 'Ana sayfa',
    }.entries) {
      await tester.tap(
        find.descendant(
          of: find.byType(NavigationBar),
          matching: find.text(entry.key),
        ),
      );
      await tester.pumpAndSettle();
      expect(_screenTitle(tester), entry.value);
    }
  });
}
