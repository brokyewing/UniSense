import 'package:flutter/material.dart';

final _headingLine = RegExp(r'^\S{0,3}\s*\*\*.+\*\*');
final _bulletPrefix = RegExp(r'^[*-]\s*');
final _boldSplit = RegExp(r'(\*\*[^*]+\*\*)');

/// `**kalın**` işaretlerini `TextSpan`a çevirir.
List<InlineSpan> boldSpans(String text, {TextStyle? boldStyle}) {
  final spans = <InlineSpan>[];
  var last = 0;
  for (final m in _boldSplit.allMatches(text)) {
    if (m.start > last) {
      spans.add(TextSpan(text: text.substring(last, m.start)));
    }
    final raw = m.group(0)!;
    spans.add(
      TextSpan(
        text: raw.substring(2, raw.length - 2),
        style: boldStyle ?? const TextStyle(fontWeight: FontWeight.w700),
      ),
    );
    last = m.end;
  }
  if (last < text.length) spans.add(TextSpan(text: text.substring(last)));
  return spans;
}

/// Rehber metnini (web `renderContent` ile aynı hafif biçim) widget'lara çevirir:
/// `**Başlık:**` satırı → alt başlık, `* / -` satırı → madde, gerisi → paragraf.
List<Widget> buildGuideBlocks(BuildContext context, String content) {
  final theme = Theme.of(context);
  final body = theme.textTheme.bodyMedium?.copyWith(height: 1.45);
  final out = <Widget>[];
  final bullets = <String>[];

  void flush() {
    if (bullets.isEmpty) return;
    out.add(
      Padding(
        padding: const EdgeInsets.only(top: 4, bottom: 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (final b in bullets)
              Padding(
                padding: const EdgeInsets.only(left: 8, bottom: 2),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('•  ', style: body),
                    Expanded(
                      child: Text.rich(
                        TextSpan(style: body, children: boldSpans(b)),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ),
      ),
    );
    bullets.clear();
  }

  for (final raw in content.split('\n')) {
    final line = raw.trim();
    if (line.isEmpty) {
      flush();
      continue;
    }
    if (line.startsWith('*') && !line.startsWith('**') ||
        line.startsWith('-')) {
      bullets.add(line.replaceFirst(_bulletPrefix, ''));
      continue;
    }
    flush();
    if (_headingLine.hasMatch(line)) {
      out.add(
        Padding(
          padding: const EdgeInsets.only(top: 14, bottom: 4),
          child: Semantics(
            header: true,
            child: Text.rich(
              TextSpan(
                style: theme.textTheme.titleSmall,
                children: boldSpans(line),
              ),
            ),
          ),
        ),
      );
    } else {
      out.add(
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Text.rich(TextSpan(style: body, children: boldSpans(line))),
        ),
      );
    }
  }
  flush();
  return out;
}
