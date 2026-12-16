import 'dart:async';
import 'dart:convert';
import 'dart:io';

/// Bellek + disk JSON önbelleği; anahtar başına TTL (ADR-9).
///
/// Değerler JSON ile uyumlu olmalıdır (Map/List/String/num/bool/null).
class CacheStore {
  CacheStore({required this.directoryProvider, DateTime Function()? now})
    : _now = now ?? DateTime.now;

  final Future<Directory> Function() directoryProvider;
  final DateTime Function() _now;
  final Map<String, _Entry> _memory = {};
  final Map<String, Future<void>> _queues = {};

  /// Anahtar başına yazım/silme sayacı: süren bir disk okumasının sonucu,
  /// araya giren değişiklikten eskiyse belleğe yazılmaz.
  final Map<String, int> _versions = {};

  void _bump(String key) => _versions[key] = (_versions[key] ?? 0) + 1;

  /// Süresi dolmamış değeri döndürür; yoksa ya da süresi dolmuşsa null.
  Future<Object?> read(String key) async {
    final entry = await _load(key);
    if (entry == null || entry.isExpired(_now())) return null;
    return entry.value;
  }

  /// Süresi dolmuş olsa da saklı değeri döndürür (çevrimdışı gösterim için).
  Future<Object?> readStale(String key) async => (await _load(key))?.value;

  Future<void> write(String key, Object? value, {required Duration ttl}) async {
    final entry = _Entry(value, _now().add(ttl));
    _memory[key] = entry;
    _bump(key);
    await _serialized(key, () async {
      try {
        final file = await _file(key);
        // Atomik yazım: geçici dosyaya yaz, sonra üzerine yeniden adlandır.
        final tmp = File('${file.path}.tmp');
        await tmp.writeAsString(jsonEncode(entry.toJson()), flush: true);
        await tmp.rename(file.path);
      } on FileSystemException {
        // Disk yazılamazsa bellek önbelleği yine de çalışır.
      }
    });
  }

  Future<void> remove(String key) async {
    _memory.remove(key);
    _bump(key);
    await _serialized(key, () async {
      try {
        final file = await _file(key);
        if (await file.exists()) await file.delete();
      } on FileSystemException {
        // Silinemeyen dosya bir sonraki okumada süresiyle elenir.
      }
    });
  }

  /// Aynı anahtara yönelik disk işlemlerini sıraya alır.
  Future<T> _serialized<T>(String key, Future<T> Function() action) {
    final previous = _queues[key] ?? Future<void>.value();
    final result = previous.then((_) => action());
    final tail = result.then<void>((_) {}, onError: (_) {});
    _queues[key] = tail;
    tail.whenComplete(() {
      if (identical(_queues[key], tail)) _queues.remove(key);
    });
    return result;
  }

  /// "Önce önbellekten göster, sonra tazele" deseni.
  ///
  /// Saklı değer varsa (bayat olsa da) hemen yayımlanır. Süresi dolmuşsa ya da
  /// hiç yoksa `fetch` çağrılır, sonuç yazılır ve yayımlanır. Önbellek varken
  /// tazeleme başarısız olursa hata yutulur; yoksa hata iletilir.
  Stream<Object?> cacheThenRefresh(
    String key, {
    required Future<Object?> Function() fetch,
    required Duration ttl,
  }) async* {
    final entry = await _load(key);
    if (entry != null) yield entry.value;
    if (entry != null && !entry.isExpired(_now())) return;
    try {
      final fresh = await fetch();
      await write(key, fresh, ttl: ttl);
      yield fresh;
    } catch (_) {
      if (entry == null) rethrow;
    }
  }

  Future<_Entry?> _load(String key) async {
    final cached = _memory[key];
    if (cached != null) return cached;
    return _serialized(key, () async {
      // Sıra beklerken bir yazım belleğe girmiş olabilir.
      final fresh = _memory[key];
      if (fresh != null) return fresh;
      final version = _versions[key];
      File? file;
      try {
        file = await _file(key);
        if (!await file.exists()) return null;
        final json = jsonDecode(await file.readAsString());
        final entry = _Entry.fromJson(json);
        // Disk okunurken aynı anahtara yazım/silme geldiyse bellek daha yeni:
        // eski diskteki değer belleği ezmemeli.
        if (_versions[key] != version) return _memory[key];
        _memory[key] = entry;
        return entry;
      } on FileSystemException {
        return null;
      } catch (_) {
        // Bozuk ya da şekli yanlış dosya: ıska say ve sil (kalıcı bozuk kalmasın).
        try {
          await file?.delete();
        } on FileSystemException {
          // Silinemezse bir sonraki yazım üzerine yazar.
        }
        return null;
      }
    });
  }

  Future<File> _file(String key) async {
    final dir = await directoryProvider();
    if (!await dir.exists()) await dir.create(recursive: true);
    return File(
      '${dir.path}${Platform.pathSeparator}${Uri.encodeComponent(key)}.json',
    );
  }
}

class _Entry {
  _Entry(this.value, this.expiresAt);

  /// Şekil yanlışsa `FormatException` atar.
  factory _Entry.fromJson(Object? json) {
    if (json is! Map || !json.containsKey('v') || json['exp'] is! int) {
      throw const FormatException('Önbellek girdisi geçersiz');
    }
    return _Entry(
      json['v'],
      DateTime.fromMillisecondsSinceEpoch(json['exp'] as int, isUtc: true),
    );
  }

  final Object? value;
  final DateTime expiresAt;

  bool isExpired(DateTime now) => !now.isBefore(expiresAt);

  Map<String, Object?> toJson() => {
    'v': value,
    'exp': expiresAt.toUtc().millisecondsSinceEpoch,
  };
}
