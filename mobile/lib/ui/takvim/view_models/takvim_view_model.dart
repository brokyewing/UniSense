import '../../../data/models/takvim.dart';
import '../../../data/repositories/takvim_repository.dart';
import '../../core/content_view_model.dart';

/// Gösterilecek etkinlik: kalan gün cihazın yerel tarihinden hesaplanır.
class TakvimItem {
  const TakvimItem({
    required this.event,
    required this.kalanGun,
    required this.devam,
  });

  final TakvimEvent event;
  final int kalanGun;

  /// Başlamış ama bitmemiş süreli etkinlik.
  final bool devam;
}

DateTime? _parseDay(String? s) {
  if (s == null || s.isEmpty) return null;
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(s);
  if (m == null) return null;
  return DateTime.utc(
    int.parse(m.group(1)!),
    int.parse(m.group(2)!),
    int.parse(m.group(3)!),
  );
}

/// Sunucudaki `news_service.takvim` mantığının yerel tarihle karşılığı:
/// kalan = tarih − bugün; başlamış ama `bitis` gelmemişse "devam" (kalan 0);
/// geçmiş etkinlikler elenir; kalan güne göre artan sıralanır.
List<TakvimItem> upcomingItems(List<TakvimEvent> events, DateTime now) {
  final today = DateTime.utc(now.year, now.month, now.day);
  final items = <TakvimItem>[];
  for (final e in events) {
    final day = _parseDay(e.tarih);
    if (day == null) continue;
    var kalan = day.difference(today).inDays;
    var devam = false;
    final end = _parseDay(e.bitis);
    if (kalan < 0 && end != null && !today.isAfter(end)) {
      devam = true;
      kalan = 0;
    }
    if (kalan < 0) continue;
    items.add(TakvimItem(event: e, kalanGun: kalan, devam: devam));
  }
  // Dart'ın sıralaması kararlı değil: eşitlikte özgün sıra korunur.
  final order = {for (var i = 0; i < items.length; i++) items[i]: i};
  items.sort((a, b) {
    final c = a.kalanGun.compareTo(b.kalanGun);
    return c != 0 ? c : order[a]!.compareTo(order[b]!);
  });
  return items;
}

/// Sınav takvimi.
class TakvimViewModel extends ContentViewModel<TakvimData> {
  TakvimViewModel(TakvimRepository repo, {DateTime Function()? clock})
    : _clock = clock ?? DateTime.now,
      super((_) => repo.watch()) {
    load('');
  }

  final DateTime Function() _clock;

  /// Yaklaşan ve devam eden etkinlikler (gösterim anındaki yerel tarihle).
  List<TakvimItem> get events =>
      upcomingItems(data?.yaklasan ?? const <TakvimEvent>[], _clock());

  /// Ön plana dönüşte: içeriği silmeden yeniden yükle ve günleri yeniden hesapla.
  void onResume() {
    refresh();
    notifyListeners();
  }

  /// Gün değişti (gece yarısı): veriyi yeniden yüklemeden günleri yeniden
  /// hesaplatmak için yeniden çizdirir.
  void onDayChanged() => notifyListeners();

  /// Bir sonraki yerel gece yarısına kalan süre (gün değişimi zamanlayıcısı).
  Duration untilNextDay() {
    final now = _clock();
    final next = DateTime(now.year, now.month, now.day + 1);
    final delta = next.difference(now);
    return delta.isNegative ? Duration.zero : delta;
  }

  /// Web ile aynı: gösterilecek etkinlik yoksa boş sayfa içerik sayılmaz.
  @override
  bool get contentReady => super.contentReady && events.isNotEmpty;
}
