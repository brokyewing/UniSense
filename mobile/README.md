# UniSense mobil (Flutter, Android)

Faz 2b F1a iskeleti: katmanlar, router, `AppConfig`, `ApiClient`, `CacheStore`,
koyu tema, Sentry (DSN boşsa kapalı). İçerik ekranları yer tutucudur (F1b);
Firebase ve AdMob bu sürümde yoktur.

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
