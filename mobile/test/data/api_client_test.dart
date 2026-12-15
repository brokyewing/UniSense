import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:unisense/data/services/api_client.dart';
import 'package:unisense/data/services/api_exception.dart';

ApiClient _client(
  MockClientHandler handler, {
  TokenProvider? token,
  Duration timeout = const Duration(seconds: 5),
}) => ApiClient(
  baseUrl: 'https://api.test',
  client: MockClient(handler),
  tokenProvider: token,
  timeout: timeout,
  retryDelay: (_) => Duration.zero,
);

http.Response _json(Object body, int status) => http.Response(
  jsonEncode(body),
  status,
  headers: {'content-type': 'application/json; charset=utf-8'},
);

void main() {
  test('başarılı yanıtı çözer ve sorgu parametrelerini ekler', () async {
    late Uri seen;
    final api = _client((req) async {
      seen = req.url;
      return _json({'ok': 'ğüşiöç'}, 200);
    });
    final result = await api.get('/x', query: {'q': 'a b'});
    expect(result, {'ok': 'ğüşiöç'});
    expect(seen.toString(), 'https://api.test/x?q=a+b');
  });

  test('token varsa Bearer başlığı gönderilir, yoksa gönderilmez', () async {
    final headers = <Map<String, String>>[];
    handler(http.Request req) async {
      headers.add(req.headers);
      return _json({}, 200);
    }

    await _client(handler, token: () async => 'abc').get('/x');
    await _client(handler, token: () async => null).get('/x');
    await _client(handler).get('/x');
    expect(headers[0]['Authorization'], 'Bearer abc');
    expect(headers[1].containsKey('Authorization'), isFalse);
    expect(headers[2].containsKey('Authorization'), isFalse);
  });

  test('POST gövdeyi JSON olarak gönderir', () async {
    late http.Request seen;
    final api = _client((req) async {
      seen = req;
      return _json({'id': 1}, 200);
    });
    await api.post('/p', body: {'a': 1});
    expect(seen.method, 'POST');
    expect(seen.headers['Content-Type'], startsWith('application/json'));
    expect(jsonDecode(seen.body), {'a': 1});
  });

  test(
    'hata gövdesindeki detail (metin) ayrıştırılır; tekrar yapılmaz',
    () async {
      var calls = 0;
      final api = _client((req) async {
        calls++;
        return _json({'detail': 'Bulunamadı'}, 404);
      });
      await expectLater(
        api.get('/x'),
        throwsA(
          isA<ApiException>()
              .having((e) => e.status, 'status', 404)
              .having((e) => e.detail, 'detail', 'Bulunamadı'),
        ),
      );
      expect(calls, 1);
    },
  );

  test('detail liste ise msg alanları birleştirilir', () async {
    final api = _client(
      (req) async => _json({
        'detail': [
          {'msg': 'alan gerekli'},
          {'msg': 'değer geçersiz'},
        ],
      }, 422),
    );
    await expectLater(
      api.get('/x'),
      throwsA(
        isA<ApiException>().having(
          (e) => e.detail,
          'detail',
          'alan gerekli; değer geçersiz',
        ),
      ),
    );
  });

  test('JSON olmayan hata gövdesinde varsayılan metin kullanılır', () async {
    final api = _client((req) async => http.Response('<html>', 500));
    await expectLater(
      api.get('/x'),
      throwsA(
        isA<ApiException>()
            .having((e) => e.status, 'status', 500)
            .having((e) => e.detail, 'detail', 'HTTP 500'),
      ),
    );
  });

  test('503 iki kez tekrarlanır (toplam 3 istek), sonra hata atar', () async {
    var calls = 0;
    final api = _client((req) async {
      calls++;
      return _json({'detail': 'uyuyor'}, 503);
    });
    await expectLater(
      api.get('/x'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 503)),
    );
    expect(calls, 3);
  });

  test('502 sonrası başarılı yanıt dönerse sonuç verilir', () async {
    var calls = 0;
    final api = _client((req) async {
      calls++;
      return calls < 2 ? _json({}, 502) : _json({'ok': true}, 200);
    });
    expect(await api.get('/x'), {'ok': true});
    expect(calls, 2);
  });

  test('ağ hatasında 2 tekrar, sonra status 0 ile ApiException', () async {
    var calls = 0;
    final api = _client((req) async {
      calls++;
      throw http.ClientException('bağlantı yok');
    });
    await expectLater(
      api.get('/x'),
      throwsA(
        isA<ApiException>().having(
          (e) => e.isNetworkError,
          'isNetworkError',
          isTrue,
        ),
      ),
    );
    expect(calls, 3);
  });

  test('zaman aşımında TEKRAR YOK: 408 atılır, tek istek gider', () async {
    var calls = 0;
    final api = _client((req) {
      calls++;
      return Completer<http.Response>().future; // hiç tamamlanmaz
    }, timeout: const Duration(milliseconds: 20));
    await expectLater(
      api.get('/x'),
      throwsA(
        isA<ApiException>()
            .having((e) => e.status, 'status', 408)
            .having((e) => e.detail, 'detail', contains('zaman aşımı')),
      ),
    );
    expect(calls, 1);
  });

  test('süre tüm denemeleri kapsar: tekrar beklerken dolarsa 408', () async {
    var calls = 0;
    final api = ApiClient(
      baseUrl: 'https://api.test',
      client: MockClient((req) async {
        calls++;
        return _json({}, 503);
      }),
      timeout: const Duration(milliseconds: 50),
      retryDelay: (_) => const Duration(seconds: 30),
    );
    final sw = Stopwatch()..start();
    await expectLater(
      api.get('/x'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 408)),
    );
    expect(calls, 1);
    expect(sw.elapsed, lessThan(const Duration(seconds: 5)));
  });

  test('süre dolunca süren istek iptal edilir (abortTrigger)', () async {
    final fake = _AbortAwareClient();
    final api = ApiClient(
      baseUrl: 'https://api.test',
      client: fake,
      timeout: const Duration(milliseconds: 20),
    );
    await expectLater(
      api.get('/x'),
      throwsA(isA<ApiException>().having((e) => e.status, 'status', 408)),
    );
    expect(fake.sent, 1);
    expect(fake.aborted, isTrue);
  });

  for (final status in [400, 401, 403, 404, 429]) {
    test('$status tekrar edilmez (tek istek)', () async {
      var calls = 0;
      final api = _client((req) async {
        calls++;
        return _json({'detail': 'x'}, status);
      });
      await expectLater(
        api.get('/x'),
        throwsA(isA<ApiException>().having((e) => e.status, 'status', status)),
      );
      expect(calls, 1);
    });
  }

  test('varsayılanlar: 65 sn süre, 2 tekrar, 1500/3000 ms bekleme', () {
    final api = ApiClient(baseUrl: 'https://api.test');
    expect(api.timeout, const Duration(seconds: 65));
    expect(api.maxRetries, 2);
    expect(api.retryDelay(0), const Duration(milliseconds: 1500));
    expect(api.retryDelay(1), const Duration(milliseconds: 3000));
  });

  test('/api/v1/push/* varsayılan olarak tekrar edilmez', () async {
    var calls = 0;
    final api = _client((req) async {
      calls++;
      return _json({}, 503);
    });
    await expectLater(
      api.post('/api/v1/push/token'),
      throwsA(isA<ApiException>()),
    );
    expect(calls, 1);
  });

  test('istek başına retries varsayılanı ezer', () async {
    var calls = 0;
    final api = _client((req) async {
      calls++;
      return _json({}, 503);
    });
    await expectLater(api.get('/x', retries: 0), throwsA(isA<ApiException>()));
    expect(calls, 1);
    calls = 0;
    await expectLater(api.get('/x', retries: 1), throwsA(isA<ApiException>()));
    expect(calls, 2);
  });

  test('HandshakeException ağ hatasıdır (status 0) ve tekrar edilir', () async {
    var calls = 0;
    final api = _client((req) async {
      calls++;
      throw const HandshakeException('sertifika');
    });
    await expectLater(
      api.get('/x'),
      throwsA(
        isA<ApiException>().having((e) => e.isNetworkError, 'net', isTrue),
      ),
    );
    expect(calls, 3);
  });

  test(
    '2xx yanıtta JSON olmayan gövde ApiException olur, tekrar yok',
    () async {
      var calls = 0;
      final api = _client((req) async {
        calls++;
        return http.Response('<html>', 200);
      });
      await expectLater(api.get('/x'), throwsA(isA<ApiException>()));
      expect(calls, 1);
    },
  );

  test('token sağlayıcı hata atarsa istek anonim devam eder', () async {
    Map<String, String>? seen;
    final api = _client((req) async {
      seen = req.headers;
      return _json({'ok': true}, 200);
    }, token: () async => throw StateError('token yok'));
    expect(await api.get('/x'), {'ok': true});
    expect(seen!.containsKey('Authorization'), isFalse);
  });

  test('bekleme süresi artar', () {
    expect(
      ApiClient.defaultRetryDelay(1),
      greaterThan(ApiClient.defaultRetryDelay(0)),
    );
  });
}

/// `abortTrigger`'ı dinleyen, yanıt vermeyen sahte istemci.
class _AbortAwareClient extends http.BaseClient {
  int sent = 0;
  bool aborted = false;

  @override
  Future<http.StreamedResponse> send(http.BaseRequest request) {
    sent++;
    final completer = Completer<http.StreamedResponse>();
    if (request is http.Abortable) {
      request.abortTrigger?.then((_) {
        aborted = true;
        if (!completer.isCompleted) {
          completer.completeError(http.RequestAbortedException(request.url));
        }
      });
    }
    return completer.future;
  }
}
