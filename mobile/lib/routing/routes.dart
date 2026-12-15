/// Web ile aynı yollar (ADR-3).
class Routes {
  const Routes._();

  static const home = '/';
  static const departments = '/bolum';
  static const departmentDetail = '/bolum/:slug';
  static const summaries = '/ozetler';
  static const summaryDetail = '/ozet/:slug';
  static const calendar = '/takvim';
}
