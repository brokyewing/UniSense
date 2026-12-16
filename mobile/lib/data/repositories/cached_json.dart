import '../services/api_client.dart';
import '../services/api_exception.dart';
import '../services/cache_store.dart';

/// Repository hata türü: ekran yalnız bunlara göre karar verir.
enum FailureKind { notFound, network, server }

class RepositoryException implements Exception {
  const RepositoryException(this.kind, [this.message = '']);

  final FailureKind kind;
  final String message;

  /// API hatasını türe çevirir: 404 → bulunamadı; ağ (0) ve zaman aşımı (408)
  /// → ağ; geri kalanı → sunucu.
  factory RepositoryException.fromApi(ApiException e) {
    final kind = switch (e.status) {
      404 => FailureKind.notFound,
      0 || 408 => FailureKind.network,
      _ => FailureKind.server,
    };
    return RepositoryException(kind, e.detail);
  }

  @override
  String toString() => 'RepositoryException($kind, $message)';
}

const _unparsable = RepositoryException(
  FailureKind.server,
  'Sunucu yanıtı çözümlenemedi.',
);

/// Ham JSON'u modele çevirir; şekil bozuksa `null`.
T? _tryParse<T>(Object? raw, T Function(Map<String, dynamic> json) parse) {
  try {
    return parse(Map<String, dynamic>.from(raw! as Map));
  } on TypeError {
    return null;
  } on FormatException {
    return null;
  }
}

/// Ağdan taze değeri alır, çözümler, çözümlenirse önbelleğe yazar.
/// Hata `RepositoryException` olarak atılır.
Future<T> fetchFresh<T>({
  required ApiClient api,
  required CacheStore cache,
  required String key,
  required String path,
  required Duration ttl,
  required T Function(Map<String, dynamic> json) parse,
}) async {
  final Object? raw;
  try {
    raw = await api.get(path);
  } on ApiException catch (e) {
    throw RepositoryException.fromApi(e);
  }
  final value = _tryParse(raw, parse);
  if (value == null) throw _unparsable;
  await cache.write(key, raw, ttl: ttl);
  return value;
}

/// "Önce önbellek, sonra tazele" (ADR-9) ile JSON uç okuyup modele çevirir.
///
/// Önbellek varsa hemen yayımlanır; süresi dolmuşsa ya da yoksa ağdan taze
/// değer alınır. Önbellek varken tazeleme hatası yutulur. Önbellekteki değer
/// çözümlenemezse ıska sayılır: silinir ve doğrudan tazelenir.
Stream<T> cachedJson<T>({
  required ApiClient api,
  required CacheStore cache,
  required String key,
  required String path,
  required Duration ttl,
  required T Function(Map<String, dynamic> json) parse,
}) async* {
  T? cached;
  final stale = await cache.readStale(key);
  if (stale != null) {
    cached = _tryParse(stale, parse);
    if (cached == null) await cache.remove(key);
  }
  if (cached != null) {
    yield cached;
    if (await cache.read(key) != null) return; // hâlâ taze
  }
  try {
    yield await fetchFresh(
      api: api,
      cache: cache,
      key: key,
      path: path,
      ttl: ttl,
      parse: parse,
    );
  } on RepositoryException {
    if (cached == null) rethrow; // önbellek varken tazeleme hatası yutulur
  }
}
