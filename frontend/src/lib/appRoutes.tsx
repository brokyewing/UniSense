/**
 * Uygulama rotaları — TEK KAYNAK.
 * - Sayfalar dinamik `import()` ile ayrı parçalara bölünür (açılış JS'i küçülür).
 * - `preloadRoute(pathname)` mevcut URL'nin sayfa modülünü render'DAN ÖNCE yükler; böylece ilk React
 *   çizimi gerçek sayfadır ve prerender içeriği Suspense yedeği yüzünden silinmez.
 * - Önyükleme, `matchRoutes` ile bu dosyadaki rota ağacını kullanır (ikinci bir rota listesi yok).
 */
import { Suspense, type ComponentType, type ReactElement } from 'react'
import { Link, matchRoutes, Navigate, useLocation, useRoutes, type RouteObject } from 'react-router-dom'
import Seo from '../components/Seo'
import App from '../App'

type Loader = () => Promise<{ default: ComponentType<any> }>

export const CHUNK_RELOAD_KEY = 'unisense_chunk_reload'

/**
 * Parça yüklenemezse (yeni dağıtım sonrası eski dosya 404) sayfayı bir kez yenile; döngüye girme.
 * Başarılı yüklemede anahtar temizlenir: sonraki dağıtımda reload hakkı yeniden doğar.
 */
export function withReload(load: Loader): Loader {
  return () => load().then(
    (mod) => {
      try {
        if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(CHUNK_RELOAD_KEY)
      } catch { /* sessionStorage yok */ }
      return mod
    },
    (err) => {
      try {
        if (typeof window !== 'undefined' && !sessionStorage.getItem(CHUNK_RELOAD_KEY)) {
          sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
          window.location.reload()
        }
      } catch { /* sessionStorage yok */ }
      throw err
    },
  )
}

// Çözülmüş sayfa bileşenleri. `React.lazy` KULLANILMAZ: lazy, modül önceden yüklenmiş olsa bile ilk
// render'da bir kez askıya alır (Suspense yedeği prerender içeriğini silerdi). Burada önyüklenmiş sayfa
// ilk render'da SENKRON çizilir; yalnız yüklenmemiş rota (istemci gezinmesi) askıya alınır.
const resolved = new Map<Loader, ComponentType<any>>()
const pending = new Map<Loader, Promise<void>>()
const failed = new Map<Loader, unknown>()

function ensure(load: Loader): Promise<void> {
  let p = pending.get(load)
  if (!p) {
    p = withReload(load)().then(
      (m) => { resolved.set(load, m.default) },
      (e) => { failed.set(load, e) },
    )
    pending.set(load, p)
  }
  return p
}

function LazyPage({ load, ...props }: { load: Loader } & Record<string, unknown>) {
  const C = resolved.get(load)
  if (C) return <C {...props} />
  if (failed.has(load)) throw failed.get(load) // ErrorBoundary
  throw ensure(load) // Suspense
}
// Sayfa yükleyicileri (her biri ayrı parça).
const loadHome: Loader = () => import('../pages/Home.jsx')
const loadSearch: Loader = () => import('../pages/Search.jsx')
const loadRecommend: Loader = () => import('../pages/Recommend.jsx')
const loadLogin: Loader = () => import('../pages/Login.jsx')
const loadTercihList: Loader = () => import('../pages/TercihList.jsx')
const loadProfile: Loader = () => import('../pages/Profile.jsx')
const loadSiralama: Loader = () => import('../pages/Siralama.jsx')
const loadPusula: Loader = () => import('../pages/Pusula.jsx')
const loadHesap: Loader = () => import('../pages/Hesap.jsx')
const loadPrivacy: Loader = () => import('../pages/Privacy.jsx')
const loadTerms: Loader = () => import('../pages/Terms.jsx')
const loadHesapSilme: Loader = () => import('../pages/HesapSilme.jsx')
const loadCompare: Loader = () => import('../pages/Compare.jsx')
const loadBolumKatalog: Loader = () => import('../pages/BolumKatalog.jsx')
const loadBolumDetay: Loader = () => import('../pages/BolumDetay.jsx')
const loadUniversiteler: Loader = () => import('../pages/Universiteler.tsx')
const loadBolumVs: Loader = () => import('../pages/BolumVs.tsx')
const loadTakvim: Loader = () => import('../pages/Takvim.jsx')
const loadCalisma: Loader = () => import('../pages/Calisma.jsx')
const loadOzetDetay: Loader = () => import('../pages/OzetDetay.jsx')
const loadLGS: Loader = () => import('../pages/LGS.jsx')
const loadTusDus: Loader = () => import('../pages/TusDus.jsx')
const loadKariyer: Loader = () => import('../pages/Kariyer.jsx')

// Eski adresler → kanonik Türkçe adresler; query/hash korunur
export const LEGACY_ROUTES: Array<[string, string]> = [
  ['/anasayfa', '/'],
  ['/home', '/'],
  ['/search', '/arama'],
  ['/recommend', '/oneriler'],
  ['/login', '/giris'],
  ['/profile', '/profil'],
  ['/privacy', '/gizlilik'],
  ['/compare', '/karsilastir'],
  ['/yanlislarim', '/notlar'], // Yanlış Defteri → Notlar (yeniden adlandırıldı)
  ['/kartlar', '/deneme'],     // Bilgi Kartları kaldırıldı → Çalışmalarım
]

function LegacyRedirect({ to }: { to: string }) {
  const loc = useLocation()
  return <Navigate to={{ pathname: to, search: loc.search, hash: loc.hash }} replace />
}

function NotFound() {
  const loc = useLocation()
  return (
    <>
      <Seo title="Sayfa Bulunamadı | UniSense" description="Aradığın sayfa bulunamadı." path={loc.pathname} noindex />
      <div className="card max-w-md mx-auto my-12 text-center space-y-4">
        <div className="text-4xl font-display font-bold gradient-text">404</div>
        <h1 className="text-xl font-display font-semibold text-white">Sayfa bulunamadı</h1>
        <p className="text-sm text-slate-400">
          Aradığın adres taşınmış veya mevcut değil.
        </p>
        <Link to="/" className="btn-primary inline-flex items-center justify-center text-sm">
          Ana sayfaya dön
        </Link>
      </div>
    </>
  )
}

/** İstemci gezinmesinde parça inerken kısa yedek (ilk açılışta önyükleme sayesinde hiç görünmez). */
function RouteFallback() {
  return <div className="py-16 text-center text-sm text-slate-500" role="status" aria-live="polite">Yükleniyor…</div>
}

function page(load: Loader, props: Record<string, unknown> = {}): ReactElement {
  return (
    <Suspense fallback={<RouteFallback />}>
      <LazyPage load={load} {...props} />
    </Suspense>
  )
}

/** [yol, yükleyici, props]; yol `''` = index rotası. */
const PAGES: Array<[string, Loader, Record<string, unknown>?]> = [
  ['', loadHome],
  ['/arama', loadSearch],
  ['/oneriler', loadRecommend],
  ['/giris', loadLogin],
  ['/tercih', loadTercihList],
  ['/profil', loadProfile],
  ['/siralama', loadSiralama],
  ['/pusula', loadPusula],
  ['/hesap', loadHesap],
  ['/gizlilik', loadPrivacy],
  ['/kullanim-kosullari', loadTerms],
  ['/hesap-silme', loadHesapSilme],
  ['/karsilastir', loadCompare],
  ['/bolum', loadBolumKatalog],
  ['/bolum/:slug', loadBolumDetay],
  ['/universiteler', loadUniversiteler],
  ['/universiteler/:ilSlug', loadUniversiteler],
  ['/bolum-karsilastir', loadBolumVs],
  ['/bolum-karsilastir/:vsSlug', loadBolumVs],
  ['/takvim', loadTakvim],
  ['/konular', loadCalisma, { tab: 'konular' }],
  ['/deneme', loadCalisma, { tab: 'deneme' }],
  ['/planim', loadCalisma, { tab: 'planim' }],
  ['/ozetler', loadCalisma, { tab: 'ozetler' }],
  ['/ozet/:slug', loadOzetDetay],
  ['/notlar', loadCalisma, { tab: 'notlar' }],
  ['/pano', loadCalisma, { tab: 'pano' }],
  ['/lgs', loadLGS],
  ['/lgs/:ilSlug', loadLGS],
  ['/tus', loadTusDus],
  ['/kariyer', loadKariyer],
]

export const appRoutes: RouteObject[] = [
  {
    element: <App />,
    children: [
      ...PAGES.map(([path, load, props]): RouteObject => (
        path === ''
          ? { index: true, element: page(load, props), handle: { load } }
          : { path, element: page(load, props), handle: { load } }
      )),
      ...LEGACY_ROUTES.map(([from, to]): RouteObject => ({ path: from, element: <LegacyRedirect to={to} /> })),
      { path: '*', element: <NotFound /> },
    ],
  },
]

/** Sayfa rotaları (index dahil) — yalnız test/duman için. */
export const PAGE_PATHS = PAGES.map(([p]) => (p === '' ? '/' : p))

/** `<Routes>` yerine: rota ağacı tek yerde. */
export function AppRoutes() {
  return useRoutes(appRoutes)
}

/**
 * Mevcut URL'nin sayfa modülünü yükler (render'dan ÖNCE çağrılır). Yükleme hatası burada yutulur;
 * sayfa render edilirken hata ErrorBoundary'ye düşer (ve withReload bir kez sayfayı yeniler).
 */
export async function preloadRoute(pathname: string): Promise<void> {
  const matches = matchRoutes(appRoutes, pathname) || []
  const loads = matches
    .map((m) => (m.route.handle as { load?: Loader } | undefined)?.load)
    .filter((l): l is Loader => !!l)
  await Promise.all(loads.map((l) => ensure(l)))
}
