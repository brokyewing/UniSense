// Reklam altyapısı yardımcıları — saf, yan etkisiz (React yok).
// import.meta.env değerleri çağrı anında okunur (modül yüklenirken sabitlenmez).

export type AdConsent = 'granted' | 'denied'

export const AD_CONSENT_KEY = 'unisense_ad_consent'
export const AD_CONSENT_EVENT = 'unisense:ad-consent'
export const AD_CONSENT_OPEN_EVENT = 'unisense:ad-consent-open'
// 160x600 reklam + üst boşluk (top-24) + etiket ≈ 716 px yükseklik ister.
export const AD_VIEWPORT_QUERY = '(min-width: 1536px) and (min-height: 760px)'

// Yaş muamelesi etiketi (<ins data-tag-for-age-treatment>): 1=CHILD, 2=TEEN, 0=UNSPECIFIED.
// Kitle 13-19 yaş olduğundan varsayılan TEEN. İstekteki etiket site düzeyi ayarın önüne geçer.
// Kaynak: https://support.google.com/adsense/answer/3248194 ve /answer/17042704
// Yayından önce avukat teyidi YAYIN-ÖNCESİ listesinde.
export const AD_AGE_TREATMENT = '2'

export function adsConfigured(): boolean {
  const env = import.meta.env
  return (
    env.VITE_ADS_ENABLED === 'true' &&
    Boolean(env.VITE_ADSENSE_CLIENT) &&
    Boolean(env.VITE_ADSENSE_SLOT_RAIL)
  )
}

// Rayın görünmediği ekranlar (telefon/tablet/dar masaüstü) için içerik içi yuva: ayrı slot gerekir.
// adsConfigured() anlamı değişmez; yuva yalnız adsConfigured() de doğruysa yapılandırılmış sayılır.
export function inlineAdConfigured(): boolean {
  return adsConfigured() && Boolean(import.meta.env.VITE_ADSENSE_SLOT_INLINE)
}

// İzin listesi: yalnız içerik temelli sayfalar. Diğer her yol false.
const AD_ROUTE_PATTERNS: RegExp[] = [
  /^\/bolum\/[^/]+$/,
  /^\/ozet\/[^/]+$/,
  /^\/universiteler(\/[^/]+)?$/,
  /^\/bolum-karsilastir(\/[^/]+)?$/,
  /^\/takvim$/,
  /^\/kariyer$/,
]

export function isAdRoute(pathname: string): boolean {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return AD_ROUTE_PATTERNS.some((re) => re.test(p))
}

export function getAdConsent(): AdConsent | null {
  try {
    const raw = window.localStorage.getItem(AD_CONSENT_KEY)
    if (!raw) return null
    const data: unknown = JSON.parse(raw)
    if (typeof data !== 'object' || data === null) return null
    const { v, status } = data as { v?: unknown; status?: unknown }
    if (v !== 1) return null
    return status === 'granted' || status === 'denied' ? status : null
  } catch {
    return null
  }
}

const GOOGLE_AD_COOKIES = ['__gads', '_gads', '__gpi', '__eoi']

// Google'ın bu alan adına yazdığı reklam çerezlerini siler (path=/; geçerli host + üst alan adı).
// DİKKAT: Google önerisi değil; KVKK rıza geri alması için iyi niyetli temizlik (uygulama tercihi).
// `__eoi` birincil kaynakta doğrulanmadı; zararsız olduğu için listede.
export function clearGoogleAdCookies(): void {
  if (typeof document === 'undefined') return
  const host = typeof location !== 'undefined' ? location.hostname : ''
  const domains = new Set<string | null>([null]) // null = domain özniteliği yok (yalnız bu host)
  if (host) domains.add(host)
  const parts = host.split('.')
  // IP ve tek etiketli host (localhost) için üst alan adı yok.
  if (parts.length >= 2 && !/^\d+(\.\d+){3}$/.test(host)) {
    for (let i = 0; i <= parts.length - 2; i++) domains.add(`.${parts.slice(i).join('.')}`)
  }
  try {
    for (const name of GOOGLE_AD_COOKIES) {
      for (const d of domains) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; max-age=0; path=/${d ? `; domain=${d}` : ''}`
      }
    }
  } catch {
    /* yoksay */
  }
}

function notify() {
  try {
    window.dispatchEvent(new Event(AD_CONSENT_EVENT))
  } catch {
    /* yoksay */
  }
}

// Kalıcı kayıt yazıldıysa true. Yazılamazsa (gizli mod/kota) false: çağıran seçimi yalnız oturum için tutar.
export function setAdConsent(status: AdConsent): boolean {
  let ok = true
  // Çerez temizliği, çağıranın "betik yüklüyse yenile" davranışından ÖNCE yapılır.
  if (status === 'denied') clearGoogleAdCookies()
  try {
    window.localStorage.setItem(
      AD_CONSENT_KEY,
      JSON.stringify({ v: 1, status, at: Date.now() }),
    )
  } catch {
    ok = false
  }
  notify()
  return ok
}

export function clearAdConsent(): void {
  clearGoogleAdCookies()
  try {
    window.localStorage.removeItem(AD_CONSENT_KEY)
  } catch {
    /* yoksay */
  }
  notify()
}

export function shouldShowAds(opts: { pathname: string; consent: AdConsent | null }): boolean {
  return adsConfigured() && isAdRoute(opts.pathname) && opts.consent === 'granted'
}

export function shouldAskConsent(consent: AdConsent | null): boolean {
  return adsConfigured() && consent === null
}

// Reklam kutusu gösterilebilecek genişlik mi? matchMedia yoksa (jsdom/eski tarayıcı) false.
export function isWideViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(AD_VIEWPORT_QUERY).matches
}

// Google betiği sayfaya yüklendi mi? (rıza geri alınınca sayfayı yenilemek için)
export function adScriptLoaded(): boolean {
  return typeof document !== 'undefined' && document.querySelector('script[src*="googlesyndication"]') !== null
}
