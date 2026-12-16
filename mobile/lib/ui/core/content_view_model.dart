import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../data/repositories/cached_json.dart';

enum ContentStatus { loading, content, error, notFound }

/// İçerik ekranlarının ortak ViewModel'i: `loading / content / error /
/// notFound` durumları ve F1c'deki reklam kapısının temeli olan [contentReady].
///
/// Sonuç, hangi anahtar (slug) için geldiğini taşır; durum yalnız GÜNCEL
/// anahtar için geçerlidir (web'deki `loadedParam === param` dersi). Anahtar
/// değişince önceki içerik ve hazır sinyali hemen düşer; geç gelen eski
/// yanıt yeni anahtarın durumunu bozamaz.
///
/// Liste ekranları sabit bir anahtarla (örn. boş metin) yüklenir.
class ContentViewModel<T> extends ChangeNotifier {
  ContentViewModel(this._source);

  final Stream<T> Function(String key) _source;

  StreamSubscription<T>? _subscription;
  String? _key;
  String? _loadedKey;
  ContentStatus _outcome = ContentStatus.loading;
  T? _data;
  FailureKind? _failure;
  bool _disposed = false;

  /// Şu an istenen anahtar (slug).
  String? get key => _key;

  /// Güncel anahtar için sonuç gelmediyse `loading`.
  ContentStatus get status => _loadedKey != null && _loadedKey == _key
      ? _outcome
      : ContentStatus.loading;

  T? get data => status == ContentStatus.content ? _data : null;

  FailureKind? get failure => status == ContentStatus.error ? _failure : null;

  /// İçerik yalnız `content` durumunda ve yalnız GÜNCEL anahtar için hazırdır.
  bool get contentReady => status == ContentStatus.content;

  /// [key] için yükler. Aynı anahtar zaten yükleniyorsa ya da yüklendiyse
  /// bir şey yapmaz (yeniden deneme için [retry]).
  void load(String key) {
    if (_disposed || key == _key) return;
    _start(key);
  }

  /// Aynı anahtarı baştan yükler (hata/yeniden dene).
  void retry() {
    final key = _key;
    if (_disposed || key == null) return;
    _loadedKey = null; // aynı anahtar: sonucu açıkça düşür → loading
    _start(key);
  }

  /// Mevcut içeriği silmeden aynı anahtarı arka planda yeniden yükler
  /// (örn. uygulama ön plana dönünce). Hata, gösterilen içeriği bozmaz.
  void refresh() {
    final key = _key;
    if (_disposed || key == null) return;
    _start(key);
  }

  /// Anahtar değişince eski sonuç silinmez; `status` onu anahtar
  /// karşılaştırmasıyla gizler (bkz. sınıf açıklaması).
  void _start(String key) {
    _subscription?.cancel();
    _key = key;
    notifyListeners();
    _subscription = _source(key).listen(
      (value) => _onData(key, value),
      onError: (Object error) => _onError(key, error),
      cancelOnError: true,
    );
  }

  void _onData(String key, T value) {
    if (_disposed || key != _key) return;
    _loadedKey = key;
    _outcome = ContentStatus.content;
    _data = value;
    _failure = null;
    notifyListeners();
  }

  void _onError(String key, Object error) {
    if (_disposed || key != _key) return;
    // İçerik zaten gösteriliyorsa (örn. önbellek) tazeleme hatası onu bozmaz.
    if (_loadedKey == key && _outcome == ContentStatus.content) return;
    final kind = error is RepositoryException ? error.kind : FailureKind.server;
    _loadedKey = key;
    _outcome = kind == FailureKind.notFound
        ? ContentStatus.notFound
        : ContentStatus.error;
    _failure = kind;
    _data = null;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    _subscription?.cancel();
    super.dispose();
  }
}
