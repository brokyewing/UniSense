import 'package:freezed_annotation/freezed_annotation.dart';

part 'takvim.freezed.dart';
part 'takvim.g.dart';

/// Sınav takvimi etkinliği (`yaklasan[]`).
@freezed
abstract class TakvimEvent with _$TakvimEvent {
  const factory TakvimEvent({
    required String id,
    @Default('') String sinav,
    @JsonKey(name: 'tam_ad') @Default('') String tamAd,
    @Default('') String tur,
    @Default('') String tarih,
    String? bitis,
    @Default(false) bool devam,
    @Default('') String aciklama,
    @Default(false) bool tahmini,
    @JsonKey(name: 'kalan_gun') @Default(0) int kalanGun,
  }) = _TakvimEvent;

  factory TakvimEvent.fromJson(Map<String, dynamic> json) =>
      _$TakvimEventFromJson(json);
}

/// `GET /api/v1/takvim`.
@freezed
abstract class TakvimData with _$TakvimData {
  const factory TakvimData({
    @Default(<TakvimEvent>[]) List<TakvimEvent> yaklasan,
  }) = _TakvimData;

  factory TakvimData.fromJson(Map<String, dynamic> json) =>
      _$TakvimDataFromJson(json);
}
