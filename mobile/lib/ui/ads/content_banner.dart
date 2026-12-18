import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../data/services/ad_unit_ids.dart';
import '../../data/services/ads_service.dart';
import '../../domain/ad_policy.dart';
import 'ads_controller.dart';

/// Web'deki içerik sayfası karşılığı (reklam `contentUrl`'u için).
const webOrigin = 'https://www.unisense.com.tr';

/// Bir içerik ekranı örneğinin banner'ı.
///
/// Kurallar (web `ads.ts`/`adContent.ts` ile aynı):
/// - içerik hazır olmadan istek yok;
/// - ekran örneği başına EN FAZLA 1 `load()`: yeniden çizim, ekran dönmesi ve
///   içerik tazelemesi yeni istek yapmaz;
/// - rıza geri alınırsa banner kaldırılır ve aynı örnekte yeniden istenmez;
/// - ekran kapanınca `dispose`.
class ContentBannerViewModel extends ChangeNotifier {
  ContentBannerViewModel({
    required this.ads,
    required this.location,
    bool? isRelease,
    bool? isAndroid,
  }) : _isRelease = isRelease ?? kReleaseMode,
       _isAndroid = isAndroid ?? defaultTargetPlatform != TargetPlatform.iOS {
    ads.addListener(_onAdsChanged);
  }

  final AdsController ads;

  /// Bu ekranın yolu (örn. `/bolum/tip`); izin listesi bununla denetlenir.
  final String location;
  final bool _isRelease;
  final bool _isAndroid;

  bool _contentReady = false;
  int _width = 0;
  bool _requested = false;
  bool _loaded = false;
  bool _disposed = false;
  AdBannerHandle? _handle;

  /// Bu örnekte `load()` istendi mi (en çok bir kez true olur).
  bool get requested => _requested;

  bool get loaded => _loaded;

  AdBannerHandle? get handle => _handle;

  /// Boyut bilinince ayrılan yükseklik; banner yoksa 0.
  int get reservedHeight => _handle?.height ?? 0;

  /// Ekran her çizildiğinde güncel durumu bildirir (istek yalnız ilk uygun anda).
  void update({required bool contentReady, required int width}) {
    _contentReady = contentReady;
    _width = width;
    _maybeRequest();
  }

  void _onAdsChanged() {
    if (_disposed) return;
    final blocked =
        ads.consent != AdConsentStatus.granted ||
        !ads.canRequestAds ||
        !ads.remoteEnabled;
    if (blocked && _handle != null) {
      // Rıza geri alındı / UMP artık izin vermiyor / uzaktan kapatıldı:
      // banner kalkar; `_requested` true kalır → yeniden istek yok.
      _release();
      notifyListeners();
      return;
    }
    _maybeRequest();
  }

  void _maybeRequest() {
    if (_disposed || _requested) return;
    final adUnitId = AdUnitIds.banner(
      isAndroid: _isAndroid,
      isRelease: _isRelease,
      configuredAndroid: ads.config.admobBannerAndroid,
      configuredIos: ads.config.admobBannerIos,
    );
    if (adUnitId == null || _width <= 0) return;
    final allowed = AdPolicy.mayRequest(
      adsEnabled: ads.config.adsEnabled,
      remoteEnabled: ads.remoteEnabled,
      consent: ads.consent,
      canRequestAds: ads.canRequestAds,
      location: location,
      contentReady: _contentReady,
      alreadyRequested: _requested,
    );
    if (!allowed) return;
    _requested = true; // eşzamanlı: yeniden giriş ikinci isteği açamaz
    unawaited(_request(adUnitId));
  }

  Future<void> _request(String adUnitId) async {
    try {
      await ads.ensureInitialized();
      if (_disposed || ads.consent != AdConsentStatus.granted) return;
      final handle = await ads.createBanner(
        adUnitId: adUnitId,
        width: _width,
        contentUrl: '$webOrigin$location',
        onLoaded: _onLoaded,
        onFailed: _onFailed,
      );
      if (handle == null) return;
      if (_disposed || ads.consent != AdConsentStatus.granted) {
        handle.dispose();
        return;
      }
      _handle = handle;
      notifyListeners(); // boyut bilindi: yer ayrılır, içerik sonradan kaymaz
      await handle.load();
    } catch (e) {
      debugPrint('Banner isteği başarısız: $e');
      _onFailed();
    }
  }

  void _onLoaded() {
    if (_disposed || _handle == null) return;
    _loaded = true;
    notifyListeners();
  }

  void _onFailed() {
    if (_disposed) return;
    _release();
    notifyListeners();
  }

  void _release() {
    _handle?.dispose();
    _handle = null;
    _loaded = false;
  }

  @override
  void dispose() {
    _disposed = true;
    ads.removeListener(_onAdsChanged);
    _release();
    super.dispose();
  }
}

/// İçerik ekranının altında sabit, anchored adaptive banner. Reklam yokken
/// hiç yer kaplamaz; boyut bilinince yer önceden ayrılır (CLS).
class ContentBanner extends StatefulWidget {
  const ContentBanner({
    super.key,
    required this.location,
    required this.contentReady,
  });

  final String location;
  final bool contentReady;

  @override
  State<ContentBanner> createState() => _ContentBannerState();
}

class _ContentBannerState extends State<ContentBanner> {
  late final ContentBannerViewModel _viewModel = ContentBannerViewModel(
    ads: context.read<AdsController>(),
    location: widget.location,
  );

  void _sync() => _viewModel.update(
    contentReady: widget.contentReady,
    width: MediaQuery.sizeOf(context).width.truncate(),
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _sync();
  }

  @override
  void didUpdateWidget(ContentBanner oldWidget) {
    super.didUpdateWidget(oldWidget);
    _sync();
  }

  @override
  void dispose() {
    _viewModel.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _viewModel,
      builder: (context, _) {
        final handle = _viewModel.handle;
        if (handle == null) return const SizedBox.shrink();
        final loaded = _viewModel.loaded;
        return Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Semantics(
              container: true,
              label: 'Reklam',
              child: SizedBox(
                height: handle.height.toDouble(),
                width: double.infinity,
                child: loaded
                    ? Center(
                        child: SizedBox(
                          width: handle.width.toDouble(),
                          height: handle.height.toDouble(),
                          child: handle.build(context),
                        ),
                      )
                    : null,
              ),
            ),
            // Banner alt sekme çubuğuna bitişik kalmasın (AdMob yerleşim kuralı):
            // reklam görünürken 10 dp boşluk + 1 px ayırıcı; yer ayrılmışken yok.
            if (loaded) ...[
              const SizedBox(height: 10),
              Divider(
                height: 1,
                thickness: 1,
                color: Theme.of(context).colorScheme.surfaceContainerHigh,
              ),
            ],
          ],
        );
      },
    );
  }
}
