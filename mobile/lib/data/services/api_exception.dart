/// API hatası. `status` 0 ise ağ/zaman aşımı hatasıdır.
class ApiException implements Exception {
  const ApiException(this.status, this.detail);

  final int status;
  final String detail;

  bool get isNetworkError => status == 0;

  @override
  String toString() => 'ApiException($status, $detail)';
}
