import 'dart:convert';
import 'dart:io';

/// `test/fixtures/api/` altındaki gerçek prod yanıt örneğini (UTF-8) okur.
/// Testler ağsızdır; yalnız bu dosyaları kullanır.
String fixtureText(String name) =>
    File('test/fixtures/api/$name').readAsStringSync(encoding: utf8);

Map<String, dynamic> fixtureJson(String name) =>
    jsonDecode(fixtureText(name)) as Map<String, dynamic>;
