import 'package:freezed_annotation/freezed_annotation.dart';

part 'api_error_body.freezed.dart';
part 'api_error_body.g.dart';

/// Backend hata gövdesi: `{"detail": "..."}` ya da FastAPI doğrulama
/// hatalarında `{"detail": [{"msg": "..."}]}`.
@freezed
abstract class ApiErrorBody with _$ApiErrorBody {
  const ApiErrorBody._();

  const factory ApiErrorBody({Object? detail}) = _ApiErrorBody;

  factory ApiErrorBody.fromJson(Map<String, dynamic> json) =>
      _$ApiErrorBodyFromJson(json);

  /// `detail` alanını okunabilir tek metne indirger; yoksa null.
  String? get message {
    final d = detail;
    if (d is String && d.trim().isNotEmpty) return d;
    if (d is List) {
      final parts = d
          .map((e) => e is Map ? e['msg'] : e)
          .whereType<String>()
          .where((s) => s.isNotEmpty)
          .toList();
      if (parts.isNotEmpty) return parts.join('; ');
    }
    return null;
  }
}
