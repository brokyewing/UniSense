import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;

import '../models/api_error_body.dart';
import 'api_exception.dart';

typedef TokenProvider = Future<String?> Function();

/// Web'deki `apiFetch`in (frontend/src/services/api.ts) Dart karşılığı (ADR-4).
///
/// - Tüm denemeleri kapsayan TEK 65 sn süre (deadline). Süre dolarsa süren
///   istek iptal edilir, tekrar yapılmaz ve `ApiException(408)` atılır.
/// - Ağ hatası ya da 502/503/504'te en çok 2 tekrar (1500 ms, 3000 ms).
///   `/api/v1/push/*` için tekrar yoktur; istek başına `retries` ile ezilebilir.
/// - Token sağlayıcı varsa Bearer başlığı; sağlayıcı hata atarsa anonim devam.
class ApiClient {
  ApiClient({
    required this.baseUrl,
    http.Client? client,
    this.tokenProvider,
    this.timeout = const Duration(seconds: 65),
    this.maxRetries = 2,
    this.retryDelay = defaultRetryDelay,
  }) : _client = client ?? http.Client();

  static const Set<int> _retryStatuses = {502, 503, 504};
  static const String _noRetryPrefix = '/api/v1/push/';

  /// Tekrar sırasına göre bekleme: 1500 ms, 3000 ms, ...
  static Duration defaultRetryDelay(int retry) =>
      Duration(milliseconds: 1500 * (retry + 1));

  final String baseUrl;
  final TokenProvider? tokenProvider;

  /// Tüm denemeleri kapsayan toplam süre.
  final Duration timeout;
  final int maxRetries;
  final Duration Function(int retry) retryDelay;
  final http.Client _client;

  Future<Object?> get(
    String path, {
    Map<String, String>? query,
    int? retries,
  }) => _send('GET', path, query: query, retries: retries);

  Future<Object?> post(String path, {Object? body, int? retries}) =>
      _send('POST', path, body: body, retries: retries);

  Future<Object?> _send(
    String method,
    String path, {
    Map<String, String>? query,
    Object? body,
    int? retries,
  }) async {
    final maxTries =
        retries ?? (path.startsWith(_noRetryPrefix) ? 0 : maxRetries);
    final uri = Uri.parse(
      '$baseUrl$path',
    ).replace(queryParameters: (query == null || query.isEmpty) ? null : query);

    final abort = Completer<void>();
    var timedOut = false;
    final timer = Timer(timeout, () {
      timedOut = true;
      if (!abort.isCompleted) abort.complete();
    });

    // `abort` tamamlanırsa bekleyen işlemi bırakır (istemci iptali desteklemese de).
    Future<T> guarded<T>(Future<T> f) => Future.any<T>([
      f,
      abort.future.then<T>((_) => throw TimeoutException('deadline')),
    ]);

    try {
      final headers = <String, String>{'Accept': 'application/json'};
      if (body != null) headers['Content-Type'] = 'application/json';
      try {
        final token = await guarded(Future.sync(() => tokenProvider?.call()));
        if (token != null && token.isNotEmpty) {
          headers['Authorization'] = 'Bearer $token';
        }
      } on TimeoutException {
        // Aşağıdaki döngüde süre dolduğu için 408'e çevrilir.
      } catch (_) {
        // Token alınamazsa anonim devam (web api.ts:25-28 gibi).
      }

      ApiException? last;
      for (var attempt = 0; attempt <= maxTries; attempt++) {
        if (timedOut) throw _timeoutError();
        if (attempt > 0) {
          await Future.any<void>([
            Future<void>.delayed(retryDelay(attempt - 1)),
            abort.future,
          ]);
          if (timedOut) throw _timeoutError();
        }
        try {
          final request = http.AbortableRequest(
            method,
            uri,
            abortTrigger: abort.future,
          )..headers.addAll(headers);
          if (body != null) request.body = jsonEncode(body);
          final streamed = await guarded(_client.send(request));
          final response = await guarded(http.Response.fromStream(streamed));
          if (response.statusCode >= 200 && response.statusCode < 300) {
            return _decode(response);
          }
          last = _toException(response);
          if (!_retryStatuses.contains(response.statusCode)) throw last;
        } on ApiException {
          rethrow;
        } on FormatException {
          throw ApiException(200, 'Sunucu yanıtı çözümlenemedi.');
        } catch (e) {
          // İptal/süre dolumu hangi istisnayla gelirse gelsin 408'dir; tekrar yok.
          if (timedOut) throw _timeoutError();
          if (e is SocketException ||
              e is HandshakeException ||
              e is http.ClientException) {
            last = ApiException(0, 'Ağ hatası: ${_message(e)}');
          } else {
            rethrow;
          }
        }
      }
      throw last!;
    } finally {
      timer.cancel();
      // Hâlâ süren (ör. kaybeden) bir istek varsa iptal et.
      if (!abort.isCompleted) abort.complete();
    }
  }

  ApiException _timeoutError() =>
      const ApiException(408, 'İstek zaman aşımına uğradı.');

  String _message(Object e) => switch (e) {
    SocketException(:final message) => message,
    HandshakeException(:final message) => message,
    http.ClientException(:final message) => message,
    _ => e.toString(),
  };

  Object? _decode(http.Response r) {
    if (r.bodyBytes.isEmpty) return null;
    return jsonDecode(utf8.decode(r.bodyBytes));
  }

  ApiException _toException(http.Response r) {
    String? detail;
    try {
      final decoded = jsonDecode(utf8.decode(r.bodyBytes));
      if (decoded is Map<String, dynamic>) {
        detail = ApiErrorBody.fromJson(decoded).message;
      }
    } on FormatException {
      // JSON olmayan gövde: aşağıdaki varsayılana düşer.
    }
    return ApiException(r.statusCode, detail ?? 'HTTP ${r.statusCode}');
  }

  void close() => _client.close();
}
