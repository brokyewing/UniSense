import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../domain/ad_policy.dart';
import 'ads_controller.dart';

const consentTitle = 'Reklam tercihin';

// TASLAK — avukat onayı bekliyor (kullanıcıya görünmez).
/// KVKK aydınlatma/rıza metni.
const consentBody =
    'UniSense ücretsizdir ve reklamlarla desteklenir. Reklamlar kişiselleştirilmemiştir: '
    'ilgi alanlarına göre profil çıkarılmaz ve içerikler yalnız çocuk ve gençlere uygun '
    '(genel izleyici) reklamlarla sınırlıdır.\n\n'
    'Reklamları Google (AdMob) sunar. Bunun için cihazına ait çerez benzeri tanımlayıcılar '
    've cihaz verileri (ör. IP adresi, cihaz bilgisi) Google ile paylaşılabilir.\n\n'
    'İzin vermezsen reklam görmezsin; uygulama aynen çalışır. Tercihini istediğin zaman '
    'uygulama çubuğundaki “Gizlilik ve reklam tercihleri” menüsünden değiştirebilirsin.';

/// "İzin ver" ve "Reddet": aynı biçim, aynı boyut, aynı ağırlık.
class ConsentActions extends StatelessWidget {
  const ConsentActions({
    super.key,
    required this.onAllow,
    required this.onDeny,
  });

  final VoidCallback onAllow;
  final VoidCallback onDeny;

  @override
  Widget build(BuildContext context) {
    final style = FilledButton.styleFrom(minimumSize: const Size(48, 48));
    return Row(
      children: [
        Expanded(
          child: FilledButton.tonal(
            style: style,
            onPressed: onDeny,
            child: const Text('Reddet'),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: FilledButton.tonal(
            style: style,
            onPressed: onAllow,
            child: const Text('İzin ver'),
          ),
        ),
      ],
    );
  }
}

/// İlk içerik ekranından önce bir kez gösterilen KVKK reklam rızası ekranı.
class ConsentScreen extends StatelessWidget {
  const ConsentScreen({super.key, required this.onAllow, required this.onDeny});

  final VoidCallback onAllow;
  final VoidCallback onDeny;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.all(24),
              children: [
                Semantics(
                  header: true,
                  child: Text(consentTitle, style: theme.textTheme.headlineSmall),
                ),
                const SizedBox(height: 16),
                Text(consentBody, style: theme.textTheme.bodyMedium),
                const SizedBox(height: 24),
                ConsentActions(onAllow: onAllow, onDeny: onDeny),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Uygulamanın en üstünde: rıza gerekiyorsa içerikten ÖNCE rıza ekranını gösterir.
class AdsConsentGate extends StatelessWidget {
  const AdsConsentGate({super.key, required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final ads = context.watch<AdsController>();
    if (!ads.ready) {
      return Semantics(
        label: 'Yükleniyor',
        liveRegion: true,
        child: ColoredBox(
          color: Theme.of(context).colorScheme.surface,
          child: const Center(child: CircularProgressIndicator()),
        ),
      );
    }
    if (ads.needsConsentPrompt) {
      return ConsentScreen(onAllow: ads.grant, onDeny: ads.deny);
    }
    return child;
  }
}

/// Uygulama çubuğu menüsü: "Gizlilik ve reklam tercihleri". Reklam özelliği
/// kapalıyken (varsayılan) hiç görünmez.
class AdsMenuButton extends StatelessWidget {
  const AdsMenuButton({super.key});

  @override
  Widget build(BuildContext context) {
    final ads = context.watch<AdsController>();
    if (!ads.ready || !ads.active) return const SizedBox.shrink();
    return PopupMenuButton<_MenuAction>(
      tooltip: 'Menü',
      onSelected: (action) {
        switch (action) {
          case _MenuAction.preferences:
            showDialog<void>(
              context: context,
              builder: (_) => const _PreferencesDialog(),
            );
          case _MenuAction.googleOptions:
            ads.showPrivacyOptions();
        }
      },
      itemBuilder: (context) => [
        const PopupMenuItem(
          value: _MenuAction.preferences,
          child: Text('Gizlilik ve reklam tercihleri'),
        ),
        if (ads.privacyOptionsRequired &&
            ads.consent == AdConsentStatus.granted)
          const PopupMenuItem(
            value: _MenuAction.googleOptions,
            child: Text('Google gizlilik seçenekleri'),
          ),
      ],
    );
  }
}

enum _MenuAction { preferences, googleOptions }

class _PreferencesDialog extends StatelessWidget {
  const _PreferencesDialog();

  @override
  Widget build(BuildContext context) {
    final ads = context.watch<AdsController>();
    final status = switch (ads.consent) {
      AdConsentStatus.granted => 'Şu an: reklam izni verilmiş.',
      AdConsentStatus.denied => 'Şu an: reklam izni verilmemiş.',
      null => 'Şu an: henüz bir tercih yapılmamış.',
    };
    return AlertDialog(
      title: const Text('Gizlilik ve reklam tercihleri'),
      scrollable: true,
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(status, style: Theme.of(context).textTheme.titleSmall),
          const SizedBox(height: 12),
          const Text(consentBody),
        ],
      ),
      actions: [
        ConsentActions(
          onAllow: () {
            ads.grant();
            Navigator.of(context).pop();
          },
          onDeny: () {
            ads.deny();
            Navigator.of(context).pop();
          },
        ),
      ],
    );
  }
}
