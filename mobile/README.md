# UniSense mobil (Flutter, Android)

Faz 2b F1a iskeleti: katmanlar, router, `AppConfig`, `ApiClient`, `CacheStore`,
koyu tema, Sentry (DSN boşsa kapalı), içerik ekranları (F1b) ve AdMob banner +
KVKK rıza akışı (F1c). Firebase bu sürümde yoktur.

## Reklam (F1c) — varsayılan KAPALI

- Açılması için `ADS_ENABLED=true` **ve** `https://www.unisense.com.tr/mobil-ayar.json`
  içinde `{"ads": true}` gerekir (dosya yok/hata → son bilinen değer, o da yoksa kapalı).
  Web'de dosya şimdilik `{"ads": false}`.
- Uzaktan kapatma: dosyaya `{"ads": false}` yazılır. Dosyayı SİLMEK reklamı kapatmaz (SPA 200 HTML döner →
  ayrıştırılamaz → son bilinen değer kullanılır). Açılış son bilinen değerle hemen başlar; taze değer arkada
  gelir (kapatma canlı uygulanır, açma bir sonraki açılışta).
- Geliştirmede (`!kReleaseMode`) `ADS_REMOTE_OVERRIDE=on|off` uzaktan anahtarı geçersiz kılar
  (`config/dev-ads.json`: `on`). Release'te YOK SAYILIR.
- KVKK rızası yokken `google_mobile_ads`/UMP'ye HİÇ dokunulmaz. Rıza → `updateRequestConfiguration`
  (teen + `maxAdContentRating=G`) → UMP → `initialize` (ilk reklam gerektiğinde) → banner.
- İstek kişiselleştirilmemiştir; yalnız `/bolum/:slug`, `/ozet/:slug`, `/takvim`; ekran örneği başına tek `load()`.
- `!kReleaseMode` iken HER ZAMAN Google test kimlikleri. Gerçek kimlikler yalnız release'te:
  `ADMOB_BANNER_ANDROID` (dart-define) ve `ADMOB_APP_ID` (ortam değişkeni ya da `-PADMOB_APP_ID`).
  Release + `ADS_ENABLED=true` iken örnek App ID kalırsa gradle derlemesi hata verir.
- Elle deneme: `flutter run --dart-define-from-file=config/dev-ads.json` (test reklamı; dosya sır içermez).
- AdMob biriminde **otomatik yenileme kapalı** olmalı (hesap ayarı).

- Paket adı / `applicationId`: `tr.com.unisense.app` — yayından sonra değiştirilemez.
- Yalnız Android (iOS F6). `minSdk` 24.

## Çalıştırma

```powershell
cd mobile
flutter pub get
dart run build_runner build --delete-conflicting-outputs   # *.g.dart / *.freezed.dart (git'e girmez)
flutter run --dart-define-from-file=config/dev.json
```

## Kabul komutları

```powershell
flutter pub get
dart run build_runner build --delete-conflicting-outputs
flutter analyze            # No issues found!
flutter test               # All tests passed!
flutter build appbundle --release --dart-define-from-file=config/dev.json
```

Emülatörde entegrasyon testi (isteğe bağlı):

```powershell
flutter emulators --launch schalk_pixel7
flutter drive --driver=test_driver/integration_test.dart --target=integration_test/smoke_test.dart -d emulator-5554 --dart-define-from-file=config/dev.json
```

## Yapılandırma (`AppConfig`)

Değerler `--dart-define-from-file=config/<ortam>.json` ile gelir. Anahtarlar:
`API_BASE_URL`, `ADS_ENABLED`, `SENTRY_DSN`. Eksik ya da geçersizse güvenli
varsayılan: API `https://unisense-api.onrender.com`, reklam kapalı, Sentry kapalı.
`config/dev.json` commit'lenir; `config/prod*.json` git'e girmez.

## Katmanlar

```
lib/
  config/    AppConfig
  routing/   go_router (web ile aynı yollar), StatefulShellRoute
  data/      models/ (freezed), services/ (ApiClient, CacheStore)
  ui/        core/ (tema, ortak bileşenler)
  app.dart, main.dart
```

`data/repositories/` ve `ui/<özellik>/{view_models,widgets}` F1b'de eklenecek.

DI: `provider`. Release derlemesi şablondaki debug imzasını kullanır (keystore F5'te).
