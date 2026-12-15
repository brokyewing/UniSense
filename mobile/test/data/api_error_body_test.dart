import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/models/api_error_body.dart';

void main() {
  test('freezed + json_serializable: metin detail', () {
    final body = ApiErrorBody.fromJson({'detail': 'hata'});
    expect(body.message, 'hata');
    expect(body, const ApiErrorBody(detail: 'hata'));
    expect(body.toJson(), {'detail': 'hata'});
  });

  test('detail yoksa message null', () {
    expect(ApiErrorBody.fromJson({}).message, isNull);
  });
}
