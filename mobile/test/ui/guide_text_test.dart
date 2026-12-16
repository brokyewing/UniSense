import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/ui/bolum/widgets/guide_text.dart';
import 'package:unisense/ui/core/tr_text.dart';

Future<void> _pump(WidgetTester tester, String content) => tester.pumpWidget(
  MaterialApp(
    home: Scaffold(
      body: Builder(
        builder: (context) =>
            ListView(children: buildGuideBlocks(context, content)),
      ),
    ),
  ),
);

void main() {
  const content =
      'Giriş metni.\n'
      '\n'
      '**🎓 Bölüm Nedir:**\n'
      'Açıklama **kalın** kısım.\n'
      '\n'
      '**📚 Tipik Dersler:**\n'
      '*   Veri Yapıları\n'
      '- Ağlar\n';

  testWidgets('`**Başlık:**` satırı alt başlıktır, madde değildir', (
    tester,
  ) async {
    await _pump(tester, content);
    // Yalnız iki gerçek madde ("*   ..." ve "- ...") madde imi alır.
    expect(find.text('•  '), findsNWidgets(2));
    // Başlıklar işaretsiz (**) gösterilir.
    for (final h in ['🎓 Bölüm Nedir:', '📚 Tipik Dersler:']) {
      expect(find.textContaining(h, findRichText: true), findsOneWidget);
    }
    expect(find.textContaining('**', findRichText: true), findsNothing);
  });

  testWidgets('madde ve paragraf ayrışır; kalın işaret kalkar', (tester) async {
    await _pump(tester, content);
    expect(
      find.textContaining('Açıklama kalın kısım.', findRichText: true),
      findsOneWidget,
    );
    expect(
      find.textContaining('Veri Yapıları', findRichText: true),
      findsOneWidget,
    );
  });

  test('boldSpans yalnız **...** işaretlerini kalına çevirir', () {
    final spans = boldSpans('a **b** c');
    expect(spans.map((s) => (s as TextSpan).text), ['a ', 'b', ' c']);
    expect((spans[1] as TextSpan).style?.fontWeight, FontWeight.w700);
  });

  group('tr_text', () {
    test('trCompare Türkçe alfabe sırasıdır', () {
      final l = [
        'Sosyal',
        'İktisat',
        'Eğitim',
        'Çevre',
        'Işık',
        'Ihlamur',
        'Doğa',
      ]..sort(trCompare);
      expect(l, [
        'Çevre',
        'Doğa',
        'Eğitim',
        'Ihlamur',
        'Işık',
        'İktisat',
        'Sosyal',
      ]);
    });

    test('formatThousands', () {
      expect(formatThousands(520), '520');
      expect(formatThousands(1000), '1.000');
      expect(formatThousands(12345), '12.345');
      expect(formatThousands(1234567), '1.234.567');
    });
  });
}
