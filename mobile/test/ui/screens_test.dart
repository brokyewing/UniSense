import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/ui/bolum/widgets/bolum_catalog_screen.dart';
import 'package:unisense/ui/bolum/widgets/bolum_detail_screen.dart';
import 'package:unisense/ui/core/content_states.dart';
import 'package:unisense/ui/ozet/widgets/ozet_detail_screen.dart';
import 'package:unisense/ui/ozet/widgets/ozet_list_screen.dart';
import 'package:unisense/ui/takvim/widgets/takvim_screen.dart';

import '../support/fakes.dart';
import '../support/pump_app.dart';

/// Bir ekranın 4 durumu: yükleniyor / içerik / hata (yeniden dene) / bulunamadı.
class _Case {
  const _Case(this.name, this.location, this.screen, this.contentText);

  final String name;
  final String location;
  final Type screen;
  final String contentText;
}

const _cases = [
  _Case(
    'bölüm kataloğu',
    '/bolum',
    BolumCatalogScreen,
    'Abaza Dili ve Edebiyatı',
  ),
  _Case(
    'bölüm detayı',
    '/bolum/bilgisayar-muhendisligi',
    BolumDetailScreen,
    'KOÇ ÜNİVERSİTESİ (İSTANBUL)',
  ),
  _Case(
    'özet listesi',
    '/ozetler',
    OzetListScreen,
    'Çarpanlara Ayırma ve Özdeşlikler',
  ),
  _Case('özet detayı', '/ozet/uslu-sayilar', OzetDetailScreen, 'Konu anlatımı'),
  _Case('takvim', '/takvim', TakvimScreen, 'KPSS-2026/2'),
];

void main() {
  for (final c in _cases) {
    group(c.name, () {
      testWidgets('yükleniyor: iskelet; 5 sn sonra "sunucu uyanıyor"', (
        tester,
      ) async {
        final app = AppHarness(
          bolum: Behavior.loading,
          ozet: Behavior.loading,
          takvim: Behavior.loading,
        );
        await app.pump(tester, c.location);
        expect(find.byType(c.screen), findsOneWidget);
        expect(find.byType(LoadingSkeleton), findsOneWidget);
        expect(find.text(slowLoadMessage), findsNothing);
        await tester.pump(const Duration(seconds: 4));
        expect(find.text(slowLoadMessage), findsNothing);
        await tester.pump(const Duration(seconds: 2));
        expect(find.text(slowLoadMessage), findsOneWidget);
      });

      testWidgets('içerik', (tester) async {
        final app = AppHarness();
        await app.pump(tester, c.location);
        expect(find.byType(LoadingSkeleton), findsNothing);
        expect(find.byType(ErrorState), findsNothing);
        if (c.screen == OzetDetailScreen || c.screen == BolumDetailScreen) {
          await tester.scrollUntilVisible(
            find.text(c.contentText),
            300,
            scrollable: find.byType(Scrollable).first,
          );
        }
        expect(find.textContaining(c.contentText), findsWidgets);
      });

      testWidgets('hata: yeniden dene içeriği getirir', (tester) async {
        final app = AppHarness(
          bolum: Behavior.network,
          ozet: Behavior.network,
          takvim: Behavior.network,
        );
        await app.pump(tester, c.location);
        expect(find.byType(ErrorState), findsOneWidget);
        expect(find.textContaining('Bağlantı kurulamadı'), findsOneWidget);
        expect(find.byType(LoadingSkeleton), findsNothing);

        app.bolum.behavior = Behavior.content;
        app.ozet.behavior = Behavior.content;
        app.takvim.behavior = Behavior.content;
        await tester.tap(find.text('Yeniden dene'));
        await tester.pump();
        await tester.pump();
        expect(find.byType(ErrorState), findsNothing);
        expect(find.byType(c.screen), findsOneWidget);
        expect(find.byType(LoadingSkeleton), findsNothing);
      });

      testWidgets('sunucu hatası ayrı mesaj verir', (tester) async {
        final app = AppHarness(
          bolum: Behavior.server,
          ozet: Behavior.server,
          takvim: Behavior.server,
        );
        await app.pump(tester, c.location);
        expect(
          find.textContaining('Sunucu şu an yanıt veremiyor'),
          findsOneWidget,
        );
        expect(find.text('Yeniden dene'), findsOneWidget);
      });

      testWidgets('bulunamadı: hatadan ayrı ekran', (tester) async {
        final app = AppHarness(
          bolum: Behavior.notFound,
          ozet: Behavior.notFound,
          takvim: Behavior.notFound,
        );
        await app.pump(tester, c.location);
        expect(find.byType(NotFoundState), findsOneWidget);
        expect(find.byType(ErrorState), findsNothing);
        expect(find.text('Yeniden dene'), findsNothing);
      });
    });
  }

  group('bölüm detayı bulunamadı metni', () {
    testWidgets('"bu bölüm için henüz rehber yok" ve geri düğmesi', (
      tester,
    ) async {
      final app = AppHarness(bolum: Behavior.notFound);
      await app.pump(tester, '/bolum/yok');
      expect(find.text('Bu bölüm için henüz rehber yok.'), findsOneWidget);
      await tester.tap(find.text('Bölüm rehberine dön'));
      await tester.pumpAndSettle();
      expect(find.byType(BolumCatalogScreen), findsOneWidget);
    });
  });

  group('süzgeçler', () {
    testWidgets('katalog araması listeyi daraltır', (tester) async {
      final app = AppHarness();
      await app.pump(tester, '/bolum');
      expect(find.text('18 bölüm'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'ABAZA');
      await tester.pump();
      expect(find.text('1 bölüm'), findsOneWidget);
      await tester.enterText(find.byType(TextField), 'zzzz');
      await tester.pump();
      expect(find.text('Aramana uyan bölüm yok.'), findsOneWidget);
    });

    testWidgets('özet listesi ders çipi filtreler', (tester) async {
      final app = AppHarness();
      await app.pump(tester, '/ozetler');
      expect(find.text('Çarpanlara Ayırma ve Özdeşlikler'), findsOneWidget);
      await tester.tap(find.widgetWithText(ChoiceChip, 'Fizik'));
      await tester.pump();
      expect(find.text('Çarpanlara Ayırma ve Özdeşlikler'), findsNothing);
      expect(find.text('FİZİK'), findsOneWidget);
    });

    testWidgets('bölüm detayında tür çipi programları süzer', (tester) async {
      final app = AppHarness();
      await app.pump(tester, '/bolum/bilgisayar-muhendisligi');
      final summary = find.textContaining('programın tabanı var');
      await tester.scrollUntilVisible(
        find.widgetWithText(ChoiceChip, 'Devlet'),
        200,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.ensureVisible(find.widgetWithText(ChoiceChip, 'Devlet'));
      await tester.pump();
      final before = tester.widget<Text>(summary).data;
      expect(before, startsWith('26 programın tabanı var'));
      await tester.tap(find.widgetWithText(ChoiceChip, 'Devlet'));
      await tester.pump();
      expect(tester.widget<Text>(summary).data, isNot(before));
      await tester.tap(find.widgetWithText(ChoiceChip, 'Tümü'));
      await tester.pump();
      expect(tester.widget<Text>(summary).data, before);
    });
  });
  group('erişilebilirlik', () {
    for (final c in _cases) {
      testWidgets('${c.name}: dokunma hedefleri ≥ 48 dp ve etiketli', (
        tester,
      ) async {
        final handle = tester.ensureSemantics();
        final app = AppHarness();
        await app.pump(tester, c.location);
        await expectLater(tester, meetsGuideline(androidTapTargetGuideline));
        await expectLater(tester, meetsGuideline(labeledTapTargetGuideline));
        handle.dispose();
      });
    }

    testWidgets('yükleniyor durumu anlamlı etiket taşır', (tester) async {
      final handle = tester.ensureSemantics();
      final app = AppHarness(bolum: Behavior.loading);
      await app.pump(tester, '/bolum');
      expect(find.bySemanticsLabel('Yükleniyor'), findsOneWidget);
      handle.dispose();
    });
  });
}
