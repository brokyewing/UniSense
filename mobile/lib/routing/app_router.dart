import 'package:go_router/go_router.dart';

import '../ui/core/not_found_screen.dart';
import '../ui/core/placeholder_screen.dart';
import '../ui/core/scaffold_with_nav_bar.dart';
import 'routes.dart';

/// Yönlendirici (ADR-3). F1a'da içerik ekranları yer tutucudur; F1b doldurur.
///
/// F1b notu: `/bolum/:slug` ve `/ozet/:slug` detayları listeden
/// `context.push` ile açılmalı ki geri tuşu listeye dönsün (`go` yığını sıfırlar).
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
                builder: (_, _) => const PlaceholderScreen(title: 'Bölümler'),
                routes: [
                  GoRoute(
                    path: ':slug',
                    builder: (_, state) => PlaceholderScreen(
                      title: 'Bölüm detayı',
                      detail: state.pathParameters['slug'],
                    ),
                  ),
                ],
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: Routes.summaries,
                builder: (_, _) => const PlaceholderScreen(title: 'Özetler'),
              ),
              GoRoute(
                path: Routes.summaryDetail,
                builder: (_, state) => PlaceholderScreen(
                  title: 'Özet detayı',
                  detail: state.pathParameters['slug'],
                ),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: Routes.calendar,
                builder: (_, _) => const PlaceholderScreen(title: 'Takvim'),
              ),
            ],
          ),
        ],
      ),
    ],
  );
}
