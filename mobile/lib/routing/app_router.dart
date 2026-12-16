import 'package:flutter/widgets.dart' show ValueKey;
import 'package:go_router/go_router.dart';

import '../ui/bolum/widgets/bolum_catalog_screen.dart';
import '../ui/bolum/widgets/bolum_detail_screen.dart';
import '../ui/core/not_found_screen.dart';
import '../ui/core/placeholder_screen.dart';
import '../ui/core/scaffold_with_nav_bar.dart';
import '../ui/ozet/widgets/ozet_detail_screen.dart';
import '../ui/ozet/widgets/ozet_list_screen.dart';
import '../ui/takvim/widgets/takvim_screen.dart';
import 'routes.dart';

/// Yönlendirici (ADR-3). Ana sayfa F1b'de hâlâ yer tutucudur.
///
/// Detaylar (`/bolum/:slug`, `/ozet/:slug`) listeden `context.push` ile
/// açılır ki geri tuşu listeye dönsün (`go` yığını sıfırlar). Detay ekranları
/// `ValueKey(slug)` taşır: slug değişince ViewModel baştan kurulur.
GoRouter buildRouter({String initialLocation = Routes.home}) {
  return GoRouter(
    initialLocation: initialLocation,
    errorBuilder: (context, state) =>
        NotFoundScreen(location: state.uri.toString()),
    routes: [
      StatefulShellRoute.indexedStack(
        builder: (context, state, shell) =>
            ScaffoldWithNavBar(navigationShell: shell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: Routes.home,
                builder: (_, _) => const PlaceholderScreen(title: 'Ana sayfa'),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: Routes.departments,
                builder: (_, _) => const BolumCatalogScreen(),
                routes: [
                  GoRoute(
                    path: ':slug',
                    builder: (_, state) {
                      final slug = state.pathParameters['slug']!;
                      return BolumDetailScreen(key: ValueKey(slug), slug: slug);
                    },
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: Routes.summaries,
                builder: (_, _) => const OzetListScreen(),
              ),
              GoRoute(
                path: Routes.summaryDetail,
                builder: (_, state) {
                  final slug = state.pathParameters['slug']!;
                  return OzetDetailScreen(key: ValueKey(slug), slug: slug);
                },
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: Routes.calendar,
                builder: (_, _) => const TakvimScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );
}
