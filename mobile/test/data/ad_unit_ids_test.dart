import 'package:flutter_test/flutter_test.dart';
import 'package:unisense/data/services/ad_unit_ids.dart';

import '../support/ads_fakes.dart';

void main() {
  test('kimlikler Google\'ın resmî test kimlikleri ile aynı', () {
    expect(AdUnitIds.androidTestBanner, 'ca-app-pub-3940256099942544/9214589741');
    expect(AdUnitIds.iosTestBanner, 'ca-app-pub-3940256099942544/2435281174');
    expect(AdUnitIds.sampleAppId, 'ca-app-pub-3940256099942544~3347511713');
  });

  test('release DIŞINDA her zaman test kimliği (yapılandırma yok sayılır)', () {
    expect(
      AdUnitIds.banner(
        isAndroid: true,
        isRelease: false,
        configuredAndroid: realLookingBannerId,
      ),
      AdUnitIds.androidTestBanner,
    );
    expect(
      AdUnitIds.banner(
        isAndroid: false,
        isRelease: false,
        configuredIos: realLookingBannerId,
      ),
      AdUnitIds.iosTestBanner,
    );
    // Yapılandırma boşken de test kimliği.
    expect(
      AdUnitIds.banner(isAndroid: true, isRelease: false),
      AdUnitIds.androidTestBanner,
    );
  });

  test('release: yapılandırılmış kimlik; boşsa istek yok', () {
    expect(
      AdUnitIds.banner(
        isAndroid: true,
        isRelease: true,
        configuredAndroid: '  $realLookingBannerId ',
      ),
      realLookingBannerId,
    );
    expect(AdUnitIds.banner(isAndroid: true, isRelease: true), isNull);
    expect(
      AdUnitIds.banner(
        isAndroid: true,
        isRelease: true,
        configuredIos: realLookingBannerId,
      ),
      isNull,
      reason: 'iOS kimliği Android\'de kullanılmaz',
    );
  });
}
