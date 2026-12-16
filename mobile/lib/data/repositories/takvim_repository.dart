import '../models/takvim.dart';
import '../services/api_client.dart';
import '../services/cache_store.dart';
import 'cached_json.dart';

/// Sınav takvimi (ADR-9: 6 saat).
class TakvimRepository {
  TakvimRepository({required this._api, required this._cache});

  static const ttl = Duration(hours: 6);

  final ApiClient _api;
  final CacheStore _cache;

  Stream<TakvimData> watch() => cachedJson(
    api: _api,
    cache: _cache,
    key: 'takvim',
    path: '/api/v1/takvim',
    ttl: ttl,
    parse: TakvimData.fromJson,
  );
}
