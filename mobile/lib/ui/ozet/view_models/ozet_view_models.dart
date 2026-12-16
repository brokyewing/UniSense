import '../../../data/models/ozet.dart';
import '../../../data/repositories/ozet_repository.dart';
import '../../core/content_view_model.dart';

class OzetGroup {
  const OzetGroup(this.ders, this.kartlar);

  final String ders;
  final List<OzetKart> kartlar;
}

/// Özet listesi: ders filtresi + derse göre gruplu liste.
class OzetListViewModel extends ContentViewModel<OzetListe> {
  OzetListViewModel(OzetRepository repo) : super((_) => repo.watchList()) {
    load('');
  }

  String? _ders;

  /// Seçili ders; `null` = tümü.
  String? get ders => _ders;

  set ders(String? value) {
    if (value == _ders) return;
    _ders = value;
    notifyListeners();
  }

  List<String> get dersler {
    final seen = <String>{};
    for (final k in data?.kartlar ?? const <OzetKart>[]) {
      seen.add(k.ders);
    }
    return seen.toList();
  }

  List<OzetGroup> get groups {
    final byDers = <String, List<OzetKart>>{};
    for (final k in data?.kartlar ?? const <OzetKart>[]) {
      if (_ders != null && k.ders != _ders) continue;
      byDers.putIfAbsent(k.ders, () => []).add(k);
    }
    return [for (final e in byDers.entries) OzetGroup(e.key, e.value)];
  }
}

/// Özet detayı (slug ile).
class OzetDetailViewModel extends ContentViewModel<OzetDetailData> {
  OzetDetailViewModel(OzetRepository repo, {String? slug})
    : super(repo.watchDetail) {
    if (slug != null) load(slug);
  }
}
