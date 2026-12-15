import 'dart:io';

import 'package:flutter/widgets.dart';
import 'package:path_provider/path_provider.dart';
import 'package:sentry_flutter/sentry_flutter.dart';

import 'app.dart';
import 'config/app_config.dart';
import 'data/services/api_client.dart';
import 'data/services/cache_store.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final config = AppConfig.fromEnvironment();

  var started = false;
  Future<void> run() async {
    started = true;
    runApp(
      UniSenseApp(
        config: config,
        apiClient: ApiClient(baseUrl: config.apiBaseUrl),
        cacheStore: CacheStore(
          directoryProvider: () async => Directory(
            '${(await getApplicationSupportDirectory()).path}/cache',
          ),
        ),
      ),
    );
  }

  // DSN boşsa Sentry hiç başlatılmaz (ADR-10).
  if (!config.sentryEnabled) {
    await run();
    return;
  }
  // Sentry başlatılamazsa bile uygulama açılır (hata izleme olmadan).
  try {
    await SentryFlutter.init((options) {
      options.dsn = config.sentryDsn;
      options.sendDefaultPii = false;
    }, appRunner: run);
  } catch (e) {
    debugPrint('Sentry başlatılamadı: $e');
    if (!started) await run();
  }
}
