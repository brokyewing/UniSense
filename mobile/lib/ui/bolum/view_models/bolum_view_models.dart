import '../../../data/models/bolum.dart';
import '../../../data/repositories/bolum_repository.dart';
import '../../core/content_view_model.dart';
import '../../core/tr_text.dart';

/// Kategori kodu → görünen ad. Canlı API'nin kodları + web'deki eski kodlar.
const Map<String, String> bolumCategoryLabels = {
  'muhendislik': 'Mühendislik',
  'saglik': 'Sağlık',
  'sosyal_hukuk': 'Sosyal / Hukuk',
  'sosyal': 'Sosyal',
  'hukuk': 'Hukuk',
  'egitim': 'Eğitim',
  'doga': 'Doğa bilimleri',
  'fen': 'Fen',
  'iktisat': 'İktisat / İdari',
  'iktisadi': 'İktisadi / İdari',
  'sanat': 'Sanat',
  'ziraat': 'Ziraat / Orman',
  'turizm': 'Turizm',
  'spor': 'Spor',
  'dil': 'Dil',
  'diger': 'Diğer',
};

String bolumCategoryLabel(String code) =>
    bolumCategoryLabels[code] ?? (code.isEmpty ? 'Diğer' : code);

class BolumGroup {
  const BolumGroup(this.label, this.items);

  final String label;
  final List<BolumSummary> items;
}

/// Bölüm kataloğu: arama + kategoriye göre gruplu liste.
class BolumCatalogViewModel extends ContentViewModel<BolumCatalog> {
  BolumCatalogViewModel(BolumRepository repo)
    : super((_) => repo.watchCatalog()) {
    load('');
  }

  String _query = '';

  String get query => _query;

  set query(String value) {
    if (value == _query) return;
    _query = value;
    notifyListeners();
  }

  /// Aramaya uyan bölümler (ad üzerinde, Türkçe küçük harfle).
  List<BolumSummary> get filtered {
    final items = data?.items ?? const <BolumSummary>[];
    final q = trLower(_query.trim());
    if (q.isEmpty) return items;
    return items.where((b) => trLower(b.name).contains(q)).toList();
  }

  /// Kategoriye göre gruplar; "Diğer" en sonda.
  List<BolumGroup> get groups {
    final byLabel = <String, List<BolumSummary>>{};
    for (final b in filtered) {
      byLabel.putIfAbsent(bolumCategoryLabel(b.category), () => []).add(b);
    }
    final labels = byLabel.keys.toList()
      ..sort((a, b) {
        if (a == 'Diğer') return 1;
        if (b == 'Diğer') return -1;
        return trCompare(a, b);
      });
    return [for (final l in labels) BolumGroup(l, byLabel[l]!)];
  }
}

/// Bölüm rehberi: slug ile yüklenir; şehir ve tür süzgeci.
class BolumDetailViewModel extends ContentViewModel<BolumDetail> {
  BolumDetailViewModel(BolumRepository repo, {String? slug})
    : super(repo.watchDetail) {
    if (slug != null) load(slug);
  }

  String _city = '';
  String _type = 'all';

  String get city => _city;
  String get type => _type;

  set city(String value) {
    if (value == _city) return;
    _city = value;
    notifyListeners();
  }

  /// `all`, `DEVLET` ya da `VAKIF`.
  set type(String value) {
    if (value == _type) return;
    _type = value;
    notifyListeners();
  }

  List<BolumProgram> get programs {
    final all = data?.programs ?? const <BolumProgram>[];
    final c = trLower(_city.trim());
    return all.where((p) {
      if (c.isNotEmpty && !trLower(p.city).contains(c)) return false;
      if (_type != 'all' && p.universityType.toUpperCase() != _type) {
        return false;
      }
      return true;
    }).toList();
  }

  /// Taban puanı olan program sayısı (süzülmüş listeden).
  int get scoredCount => programs.where((p) => p.baseScore != null).length;
}
