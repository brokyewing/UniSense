import '../models/bolum.dart';
import '../services/api_client.dart';
import '../services/cache_store.dart';
import 'cached_json.dart';

/// Bölüm kataloğu ve bölüm rehberi (ADR-9: 7 gün).
class BolumRepository {
  BolumRepository({required this._api, required this._cache});

  static const ttl = Duration(days: 7);

  final ApiClient _api;
  final CacheStore _cache;

  Stream<BolumCatalog> watchCatalog() => cachedJson(
    api: _api,
    cache: _cache,
    key: 'bolumler',
    path: '/api/v1/bolumler',
    ttl: ttl,
    parse: BolumCatalog.fromJson,
  );

  /// 404 → `FailureKind.notFound` ("bu bölüm için rehber yok").
  Stream<BolumDetail> watchDetail(String slug) => cachedJson(
    api: _api,
    cache: _cache,
    key: 'bolum/$slug',
    path: '/api/v1/bolum/${Uri.encodeComponent(slug)}',
    ttl: ttl,
    parse: BolumDetail.fromJson,
  );
}
