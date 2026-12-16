import 'package:freezed_annotation/freezed_annotation.dart';

part 'bolum.freezed.dart';
part 'bolum.g.dart';

/// `GET /api/v1/bolumler` satırı. Bilinmeyen alanlar yok sayılır.
@freezed
abstract class BolumSummary with _$BolumSummary {
  const factory BolumSummary({
    required String slug,
    required String name,
    @Default('') String category,
    @JsonKey(name: 'program_count') @Default(0) int programCount,
    @Default('') String summary,
  }) = _BolumSummary;

  factory BolumSummary.fromJson(Map<String, dynamic> json) =>
      _$BolumSummaryFromJson(json);
}

/// `GET /api/v1/bolumler`.
@freezed
abstract class BolumCatalog with _$BolumCatalog {
  const factory BolumCatalog({
    @Default(0) int total,
    @Default(<BolumSummary>[]) List<BolumSummary> items,
  }) = _BolumCatalog;

  factory BolumCatalog.fromJson(Map<String, dynamic> json) =>
      _$BolumCatalogFromJson(json);
}

/// Bölümü veren bir üniversite programı.
@freezed
abstract class BolumProgram with _$BolumProgram {
  const factory BolumProgram({
    @JsonKey(name: 'department_code') required String departmentCode,
    @JsonKey(name: 'university_name') @Default('') String universityName,
    @JsonKey(name: 'university_type') @Default('') String universityType,
    @Default('') String city,
    @JsonKey(name: 'base_score') double? baseScore,
    @JsonKey(name: 'base_rank') int? baseRank,
    int? quota,
    @Default('') String scholarship,
    @JsonKey(name: 'education_language') @Default('') String educationLanguage,
  }) = _BolumProgram;

  factory BolumProgram.fromJson(Map<String, dynamic> json) =>
      _$BolumProgramFromJson(json);
}

/// `GET /api/v1/bolum/{slug}`.
@freezed
abstract class BolumDetail with _$BolumDetail {
  const factory BolumDetail({
    required String slug,
    required String name,
    @JsonKey(name: 'program_count') @Default(0) int programCount,
    @JsonKey(name: 'data_yili') int? dataYili,
    @Default('') String content,
    @Default(<BolumProgram>[]) List<BolumProgram> programs,
  }) = _BolumDetail;

  factory BolumDetail.fromJson(Map<String, dynamic> json) =>
      _$BolumDetailFromJson(json);
}
