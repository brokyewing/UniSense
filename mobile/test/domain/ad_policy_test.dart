import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:unisense/domain/ad_policy.dart';
import 'package:unisense/routing/app_router.dart';

/// Yönlendiricideki TÜM `GoRoute` yollarını (iç içe + shell dalları) toplar.
Set<String> _allRoutePaths(List<RouteBase> routes, [String parent = '']) {
  final out = <String>{};
  for (final route in routes) {
    if (route is GoRoute) {
      final path = route.path.startsWith('/')
          ? route.path
          : (parent == '/' || parent.isEmpty
                ? '/${route.path}'
                : '$parent/${route.path}');
      out.add(path);
      out.addAll(_allRoutePaths(route.routes, path));
    } else if (route is StatefulShellRoute) {
      for (final branch in route.branches) {
        out.addAll(_allRoutePaths(branch.routes, parent));
      }
    } else {
      out.addAll(_allRoutePaths(route.routes, parent));
    }
  }
  return out;
}

bool _may({
  bool adsEnabled = true,
  bool remoteEnabled = true,
  AdConsentStatus? consent = AdConsentStatus.granted,
  bool canRequestAds = true,
  String location = '/takvim',
  bool contentReady = true,
  bool alreadyRequested = false,
}) => AdPolicy.mayRequest(
  adsEnabled: adsEnabled,
  remoteEnabled: remoteEnabled,
  consent: consent,
  canRequestAds: canRequestAds,
  location: location,
  contentReady: contentReady,
  alreadyRequested: alreadyRequested,
);

void main() {
  group('rota izin listesi', () {
    test('tüm GoRoute yolları gezilir: yalnız 3 içerik ekranı reklamlı', () {
      final paths = _allRoutePaths(buildRouter().configuration.routes);
      // Beklenen tüm yollar gerçekten yönlendiricide var (tablo eskimesin).
      expect(
        paths,
        containsAll(<String>[
          '/',
          '/bolum',
          '/bolum/:slug',
          '/ozetler',
          '/ozet/:slug',
          '/takvim',
        ]),
      );
      final ads = {
        for (final p in paths)
          if (AdPolicy.isAdRoute(p.replaceAll(':slug', 'ornek'))) p,
      };
      expect(ads, {'/bolum/:slug', '/ozet/:slug', '/takvim'});
    });

    test('izinli yollar (sondaki / ve sorgu yok sayılır)', () {
      for (final p in [
        '/bolum/tip',
        '/bolum/tip/',
        '/bolum/bilgisayar-muhendisligi?x=1',
        '/ozet/uslu-sayilar',
        '/takvim',
        '/takvim/',
      ]) {
        expect(AdPolicy.isAdRoute(p), isTrue, reason: p);
      }
    });

    test('diğer her yol reklamsız', () {
      for (final p in [
        '',
        '/',
        '/bolum',
        '/bolum/',
        '/bolum/a/b',
        '/ozetler',
        '/ozet',
        '/takvim/x',
        '/konular',
        '/profil',
        '/yok/boyle/bir/yer',
        'bolum/tip',
      ]) {
        expect(AdPolicy.isAdRoute(p), isFalse, reason: p);
      }
    });
  });

  group('kapı doğruluk tablosu', () {
    test('hepsi sağlanınca istek serbest', () {
      expect(_may(), isTrue);
    });

    test('koşullardan biri bozulunca istek yok', () {
      expect(_may(adsEnabled: false), isFalse, reason: 'ADS_ENABLED');
      expect(_may(remoteEnabled: false), isFalse, reason: 'uzaktan anahtar');
      expect(_may(consent: null), isFalse, reason: 'KVKK karar yok');
      expect(
        _may(consent: AdConsentStatus.denied),
        isFalse,
        reason: 'KVKK ret',
      );
      expect(_may(canRequestAds: false), isFalse, reason: 'UMP');
      expect(_may(location: '/ozetler'), isFalse, reason: 'rota');
      expect(_may(contentReady: false), isFalse, reason: 'içerik hazır değil');
      expect(_may(alreadyRequested: true), isFalse, reason: 'ikinci istek');
    });

    test('2^7 birleşim: yalnız hepsi doğruyken serbest', () {
      var allowed = 0;
      for (var mask = 0; mask < 128; mask++) {
        bool bit(int i) => mask & (1 << i) != 0;
        final ok = _may(
          adsEnabled: bit(0),
          remoteEnabled: bit(1),
          consent: bit(2) ? AdConsentStatus.granted : AdConsentStatus.denied,
          canRequestAds: bit(3),
          location: bit(4) ? '/bolum/tip' : '/ozetler',
          contentReady: bit(5),
          alreadyRequested: !bit(6),
        );
        if (ok) allowed++;
        expect(ok, mask == 127, reason: 'maske $mask');
      }
      expect(allowed, 1);
    });
  });
}
