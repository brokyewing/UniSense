import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import 'config/app_config.dart';
import 'data/services/api_client.dart';
import 'data/services/cache_store.dart';
import 'routing/app_router.dart';
import 'ui/core/app_theme.dart';

class UniSenseApp extends StatefulWidget {
  const UniSenseApp({
    super.key,
    required this.config,
    required this.apiClient,
    required this.cacheStore,
  });

  final AppConfig config;
  final ApiClient apiClient;
  final CacheStore cacheStore;

  @override
  State<UniSenseApp> createState() => _UniSenseAppState();
}

class _UniSenseAppState extends State<UniSenseApp> {
  late final GoRouter _router = buildRouter();

  @override
  void dispose() {
    _router.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MultiProvider(
      providers: [
        Provider<AppConfig>.value(value: widget.config),
        Provider<ApiClient>.value(value: widget.apiClient),
        Provider<CacheStore>.value(value: widget.cacheStore),
      ],
      child: MaterialApp.router(
        title: 'UniSense',
        debugShowCheckedModeBanner: false,
        theme: buildDarkTheme(),
        darkTheme: buildDarkTheme(),
        themeMode: ThemeMode.dark,
        routerConfig: _router,
      ),
    );
  }
}
