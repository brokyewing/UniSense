import 'package:freezed_annotation/freezed_annotation.dart';

part 'ozet.freezed.dart';
part 'ozet.g.dart';

/// Çözümlü örnek.
@freezed
abstract class OzetOrnek with _$OzetOrnek {
  const factory OzetOrnek({
    @Default('') String soru,
    @Default(<String>[]) List<String> cozum,
    @Default('') String cevap,
  }) = _OzetOrnek;

  factory OzetOrnek.fromJson(Map<String, dynamic> json) =>
      _$OzetOrnekFromJson(json);
}

/// Formül/konu özeti kartı (`kartlar[]`).
@freezed
abstract class OzetKart with _$OzetKart {
  const factory OzetKart({
    required String slug,
    @Default('') String ders,
    @Default('') String seviye,
    @Default('') String konu,
    @Default('') String baslik,
    @Default('') String ozet,
    @Default(<String>[]) List<String> maddeler,
    @Default(<String>[]) List<String> aciklama,
    @Default(<OzetOrnek>[]) List<OzetOrnek> ornekler,
    @JsonKey(name: 'sik_hatalar') @Default(<String>[]) List<String> sikHatalar,
    @Default(<String>[]) List<String> ilgili,
  }) = _OzetKart;

  factory OzetKart.fromJson(Map<String, dynamic> json) =>
      _$OzetKartFromJson(json);
}

/// `GET /api/v1/ozet-kartlar`.
@freezed
abstract class OzetListe with _$OzetListe {
  const factory OzetListe({
    @JsonKey(name: 'not') @Default('') String notLine,
    @Default(<OzetKart>[]) List<OzetKart> kartlar,
  }) = _OzetListe;

  factory OzetListe.fromJson(Map<String, dynamic> json) =>
      _$OzetListeFromJson(json);
}
