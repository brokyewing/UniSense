import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  AD_AGE_TREATMENT,
  AD_CONSENT_EVENT,
  AD_CONSENT_KEY,
  AD_VIEWPORT_QUERY,
  getAdConsent,
  inlineAdConfigured,
  isWideViewport,
  shouldShowAds,
  type AdConsent,
} from '../lib/ads'
import {
  adPushed,
  adServedAt,
  adServedByOther,
  getAdContentPath,
  getAdServed,
  hasAdContent,
  normalizeAdPath,
  requestAd,
  useAdStore,
} from '../lib/adContent'

/**
 * Yuvanın bu yol ziyaretinde görünüp görünmeyeceğini belirleyen ortak karar (yuva + sayfa hook'u).
 * `enabled` false ise (bayrak/slot kapalı) dinleyici, matchMedia ya da depo aboneliği kaydedilmez ve okuma yapılmaz.
 * `isSlot`: gerçek yuva örneği mi (yeniden bağlanınca "bu yol zaten istendi" ise baştan harcanmış sayılır)
 * yoksa yalnız karar okuyan sayfa örneği mi.
 */
function useInlineAdState(isSlot: boolean, enabled: boolean) {
  const { pathname } = useLocation()
  const [consent, setConsent] = useState<AdConsent | null>(() => (enabled ? getAdConsent() : null))
  const [wide, setWide] = useState<boolean>(() => (enabled ? isWideViewport() : false))

  useEffect(() => {
    if (!enabled) return
    // Rıza değişimi: yalnız durumu eşler. Betik yüklüyken rıza kalkınca sayfa yenileme AdRail'de (her zaman bağlı).
    const sync = () => setConsent(getAdConsent())
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== AD_CONSENT_KEY) return
      setConsent(getAdConsent())
    }
    window.addEventListener(AD_CONSENT_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(AD_CONSENT_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [enabled])

  useEffect(() => {
    if (!enabled || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(AD_VIEWPORT_QUERY)
    const onChange = () => setWide(mq.matches)
    onChange()
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [enabled])

  const contentPath = useAdStore(getAdContentPath, enabled)
  const served = useAdStore(getAdServed, enabled)
  // Bu yol için istek yapıldı mı? Yapıldıysa boyut değişimi yuvayı kaldırmaz/yeniden oluşturmaz
  // (kullanıcı isteği olmayan yenileme yasağı: support.google.com/adsense/answer/1346295).
  const [servedPath, setServedPath] = useState<string | null>(null)
  if (servedPath !== null && servedPath !== pathname) setServedPath(null)
  // Tek ziyaret = tek istek: rıza geri alınınca yuva kalkar; yeniden verilse de aynı yolda yeni istek olmaz.
  // Yuva yeniden bağlanırsa (ör. sekme değişimi) ve bu yol ziyaretinde zaten istek yapıldıysa baştan "harcanmış" sayılır.
  const [spentPath, setSpentPath] = useState<string | null>(() =>
    enabled && isSlot && adServedAt(pathname) ? pathname : null,
  )
  if (spentPath !== null && spentPath !== pathname) setSpentPath(null)

  const eligible =
    enabled && shouldShowAds({ pathname, consent }) && hasAdContent(pathname, contentPath)
  // Sayfa örneği kendi push'unu yapmaz; yuvanın isteğini depodan görür.
  const servedHere = served !== null && served.owner === 'inline' && served.path === normalizeAdPath(pathname)
  const hasServed = servedPath === pathname || servedHere
  if (hasServed && !eligible && spentPath !== pathname) setSpentPath(pathname)
  const otherServed = adServedByOther(served, pathname, 'inline')
  // Ray görünecek ekranda (wide) yuva İLK istek için çıkmaz; sonrasında ekran değişse de yuva kalır.
  const show = eligible && spentPath !== pathname && !otherServed && (hasServed || !wide)
  return { pathname, show, wide, setConsent, setServedPath }
}

/**
 * Sayfa hook'u: yuva bu yol ziyaretinde GERÇEKTEN görünecek mi? Listeyi/tabloyu bölmek gibi DOM değişiklikleri
 * yalnız true iken yapılmalı; false iken sayfa reklamsız tabanla aynı kalır. Koşulsuz, en üst düzeyde çağır.
 */
export function useInlineAdVisible(): boolean {
  return useInlineAdState(false, inlineAdConfigured()).show
}

/**
 * İçerik içi duyarlı reklam yuvası: AdRail'in görünmediği her ekranda (telefon, tablet, dar/kısa masaüstü)
 * sayfa akışında tek <ins>. Ray ile birlikte bir yol ziyaretinde TOPLAM en fazla bir istek.
 *
 * Görünürlük JS ile belirlenir (CSS kırılım sınıfıyla GİZLENMEZ): ray yalnız AD_VIEWPORT_QUERY
 * eşleşince çıkar; yuva yalnız eşleşmeyince istenir. Böylece gizli bir öğeye asla push yapılmaz
 * (1536 px'ten geniş ama 760 px'ten kısa ekranda ray JS ile kapalıdır, CSS bunu yakalayamaz).
 * Rıza yoksa, bayrak/slot eksikse ya da içerik sinyali yoksa hiçbir şey render edilmez.
 * Izgara içinde `col-span-full` ile tam satır kaplar.
 */
export default function AdInline() {
  // Dış koruma: yapılandırma çalışma boyunca sabit; bayrak kapalıyken iç bileşen hiç bağlanmaz
  // (dinleyici, matchMedia ya da depo aboneliği kaydı yok).
  if (!inlineAdConfigured()) return null
  return <AdInlineSlot />
}

function AdInlineSlot() {
  const { pathname, show, wide, setConsent, setServedPath } = useInlineAdState(true, true)
  const insRef = useRef<HTMLModElement>(null)
  const client = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined
  const slot = import.meta.env.VITE_ADSENSE_SLOT_INLINE as string | undefined

  useEffect(() => {
    const ins = insRef.current
    if (!show || !client || !ins) return
    if (adPushed(ins)) {
      setServedPath(pathname)
      return
    }
    // Bayat durum koruması: istekten hemen önce depolamadaki rızayı yeniden oku.
    const fresh = getAdConsent()
    if (fresh !== 'granted') {
      setConsent(fresh)
      return
    }
    // Ortak yükleyici: yol ziyaretinde ray istek yaptıysa false döner, yuva istemez.
    if (requestAd(client, ins, pathname, 'inline')) setServedPath(pathname)
  }, [show, pathname, client, wide, setConsent, setServedPath])

  if (!show) return null

  return (
    <aside aria-label="Reklam" className="my-4 col-span-full">
      <div className="text-[10px] uppercase tracking-wide text-slate-500 mb-1">Reklam</div>
      <div style={{ minHeight: 280 }}>
        <ins
          key={pathname}
          ref={insRef}
          className="adsbygoogle"
          data-ad-client={client}
          data-ad-slot={slot}
          data-ad-format="auto"
          data-full-width-responsive="true"
          data-tag-for-age-treatment={AD_AGE_TREATMENT}
          style={{ display: 'block' }}
        />
      </div>
    </aside>
  )
}
