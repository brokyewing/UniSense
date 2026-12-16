import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:unisense/data/models/bolum.dart';
import 'package:unisense/data/models/ozet.dart';
import 'package:unisense/data/models/takvim.dart';
import 'package:unisense/data/repositories/bolum_repository.dart';
import 'package:unisense/data/repositories/cached_json.dart';
import 'package:unisense/data/repositories/ozet_repository.dart';
import 'package:unisense/data/repositories/takvim_repository.dart';
import 'package:unisense/data/services/api_client.dart';
import 'package:unisense/data/services/cache_store.dart';

import 'fixtures.dart';

/// Sahte repository'lerin davranışı.
enum Behavior { content, loading, network, server, notFound }

Stream<T> _behave<T>(Behavior b, T Function() content) {
  switch (b) {
    case Behavior.content:
      return Stream.value(content());
    case Behavior.loading:
      return StreamController<T>().stream; // hiç yayımlamaz
    case Behavior.network:
      return Stream.error(const RepositoryException(FailureKind.network));
    case Behavior.server:
      return Stream.error(const RepositoryException(FailureKind.server));
    case Behavior.notFound:
      return Stream.error(const RepositoryException(FailureKind.notFound));
  }
}

ApiClient _unusedApi() => ApiClient(baseUrl: 'http://127.0.0.1:9');
CacheStore _unusedCache() =>
    CacheStore(directoryProvider: () async => Directory.systemTemp);

class FakeBolumRepository extends BolumRepository {
  FakeBolumRepository([this.behavior = Behavior.content])
    : super(api: _unusedApi(), cache: _unusedCache());

  Behavior behavior;

  @override
  Stream<BolumCatalog> watchCatalog() => _behave(
    behavior,
    () => BolumCatalog.fromJson(fixtureJson('bolumler.json')),
  );

  @override
  Stream<BolumDetail> watchDetail(String slug) => _behave(
    behavior,
    () => BolumDetail.fromJson(fixtureJson('bolum_detay.json')),
  );
}

class FakeOzetRepository extends OzetRepository {
  FakeOzetRepository([this.behavior = Behavior.content])
    : super(api: _unusedApi(), cache: _unusedCache());

  Behavior behavior;

  /// `watchDetail` gerçek mantığı kullanır (listeden slug seçer).
  @override
  Stream<OzetListe> watchList() => _behave(
    behavior,
    () => OzetListe.fromJson(fixtureJson('ozet_kartlar.json')),
  );

  /// Zorla tazeleme: sahte davranışı izler (ağ yok).
  @override
  Future<OzetListe> refreshList() => watchList().first;
}

class FakeTakvimRepository extends TakvimRepository {
  FakeTakvimRepository([this.behavior = Behavior.content])
    : super(api: _unusedApi(), cache: _unusedCache());

  Behavior behavior;

  /// `watch` çağrı sayısı (ön plana dönüşte tazeleme testi).
  int calls = 0;

  @override
  Stream<TakvimData> watch() {
    calls++;
    return _behave(
      behavior,
      () => TakvimData.fromJson(fixtureJson('takvim.json')),
    );
  }
}

/// Çağrı sayacı olan `MockClient`: yol → (durum, gövde).
class RecordingClient {
  RecordingClient(this.routes);

  final Map<String, (int, String)> routes;
  final List<String> requests = [];

  /// Yanıt yerine atılacak istisna (ağ hatası simülasyonu).
  Object? failWith;

  MockClient get client => MockClient((request) async {
    requests.add(request.url.path);
    final fail = failWith;
    if (fail != null) throw fail;
    final hit = routes[request.url.path];
    if (hit == null) return http.Response('{"detail":"yok"}', 404);
    return http.Response.bytes(
      utf8.encode(hit.$2),
      hit.$1,
      headers: {'content-type': 'application/json; charset=utf-8'},
    );
  });

  ApiClient api({int maxRetries = 0}) => ApiClient(
    baseUrl: 'https://api.test',
    client: client,
    maxRetries: maxRetries,
    retryDelay: (_) => Duration.zero,
  );
}
