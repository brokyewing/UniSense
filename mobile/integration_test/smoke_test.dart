import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:integration_test/integration_test.dart';
import 'package:unisense/app.dart';
import 'package:unisense/config/app_config.dart';
import 'package:unisense/data/services/api_client.dart';
import 'package:unisense/data/services/cache_store.dart';

void main() {
  IntegrationTestWidgetsFlutterBinding.ensureInitialized();

  testWidgets('uygulama açılır ve alt gezinme görünür', (tester) async {
    await tester.pumpWidget(
      UniSenseApp(
        config: AppConfig.fromValues(),
        apiClient: ApiClient(baseUrl: AppConfig.defaultApiBaseUrl),
        cacheStore: CacheStore(
          directoryProvider: () async => Directory.systemTemp,
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(NavigationBar), findsOneWidget);
    for (final label in ['Ana sayfa', 'Bölümler', 'Özetler', 'Takvim']) {
      expect(find.text(label), findsWidgets);
    }
  });
}
