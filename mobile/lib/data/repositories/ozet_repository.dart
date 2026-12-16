import '../models/ozet.dart';
import '../services/api_client.dart';
import '../services/cache_store.dart';
import 'cached_json.dart';

/// Özet detayı: kart ve ilgili kartların başlık tablosu.
class OzetDetailData {
  const OzetDetailData({required this.kart, required this.titles});

  final OzetKart kart;

  /// slug → başlık (ilgili özet bağlantıları için).
  final Map<String, String> titles;
}

/// Özet kartları (ADR-9: 7 gün). Tek uç tüm kartları döndürür; detay slug ile
/// bu listeden seçilir (web `OzetDetay` ile aynı).
class OzetRepository {
  OzetRepository({required this._api, required this._cache});

  static const ttl = Duration(days: 7);

  final ApiClient _api;
  final CacheStore _cache;

  Stream<OzetListe> watchList() => cachedJson(
    api: _api,
    cache: _cache,
    key: 'ozet-kartlar',
    path: '/api/v1/ozet-kartlar',
    ttl: ttl,
    parse: OzetListe.fromJson,
  );

  /// Önbelleği atlayıp listeyi ağdan alır (testlerde geçersiz kılınır).
  Future<OzetListe> refreshList() => fetchFresh(
    api: _api,
    cache: _cache,
    key: 'ozet-kartlar',
    path: '/api/v1/ozet-kartlar',
    ttl: ttl,
    parse: OzetListe.fromJson,
  );

  /// Slug listede yoksa (zorla tazelemeden sonra da) `FailureKind.notFound`.
  Stream<OzetDetailData> watchDetail(String slug) async* {
    var found = false;
    await for (final list in watchList()) {
      final kart = list.kartlar.where((k) => k.slug == slug).firstOrNull;
      if (kart == null) continue;
      found = true;
      yield OzetDetailData(
        kart: kart,
        titles: {for (final k in list.kartlar) k.slug: k.baslik},
      );
    }
    if (found) return;
    // Slug yok: önbellek (taze ya da bayat) eski olabilir. Bir kez zorla
    // tazele; ağ yoksa "bulunamadı" değil ağ hatası ver.
    final list = await refreshList();
    final kart = list.kartlar.where((k) => k.slug == slug).firstOrNull;
    if (kart == null) {
      throw const RepositoryException(
        FailureKind.notFound,
        'Bu özet bulunamadı.',
      );
    }
    yield OzetDetailData(
      kart: kart,
      titles: {for (final k in list.kartlar) k.slug: k.baslik},
    );
  }
}
