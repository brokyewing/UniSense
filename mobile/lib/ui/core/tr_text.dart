/// Türkçe büyük/küçük harf kuralıyla küçültür (`İ→i`, `I→ı`);
/// Dart'ın `toLowerCase`i bunları doğru çevirmez (web: `toLocaleLowerCase('tr')`).
String trLower(String s) =>
    s.replaceAll('İ', 'i').replaceAll('I', 'ı').toLowerCase();

/// Türkçe kuralıyla büyütür (`i→İ`, `ı→I`); `toUpperCase` bunları doğru çevirmez.
String trUpper(String s) =>
    s.replaceAll('i', 'İ').replaceAll('ı', 'I').toUpperCase();

const _trAlphabet = 'abcçdefgğhıijklmnoöprsştuüvyz';

/// Türkçe alfabe sırasıyla karşılaştırır (`İ` `I`dan sonra, `Ç` `C`den sonra).
/// Alfabe dışı karakterler alfabedekilerden sonra, kod sırasıyla gelir.
int trCompare(String a, String b) {
  final x = trLower(a);
  final y = trLower(b);
  final n = x.length < y.length ? x.length : y.length;
  for (var i = 0; i < n; i++) {
    if (x[i] == y[i]) continue;
    final ix = _trAlphabet.indexOf(x[i]);
    final iy = _trAlphabet.indexOf(y[i]);
    if (ix >= 0 && iy >= 0) return ix.compareTo(iy);
    if (ix >= 0) return -1;
    if (iy >= 0) return 1;
    return x.codeUnitAt(i).compareTo(y.codeUnitAt(i));
  }
  return x.length.compareTo(y.length);
}

/// Binlik ayırıcı nokta: `12345 → 12.345` (tr).
String formatThousands(int n) {
  final s = n.abs().toString();
  final buf = StringBuffer(n < 0 ? '-' : '');
  for (var i = 0; i < s.length; i++) {
    if (i > 0 && (s.length - i) % 3 == 0) buf.write('.');
    buf.write(s[i]);
  }
  return buf.toString();
}
