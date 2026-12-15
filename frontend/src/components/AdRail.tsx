import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  AD_AGE_TREATMENT,
  AD_CONSENT_EVENT,
  AD_CONSENT_KEY,
  AD_VIEWPORT_QUERY,
  adScriptLoaded,
  getAdConsent,
  isWideViewport,
  shouldShowAds,
  type AdConsent,
} from '../lib/ads'
import { getAdContentPath, hasAdContent, subscribeAdContent } from '../lib/adContent'

type AdsByGoogle = unknown[] & { requestNonPersonalizedAds?: number }

declare global {
  interface Window {
    adsbygoogle?: AdsByGoogle
  }
}

// Aynı <ins> için en fazla bir push (StrictMode çift effect'ine karşı).
const pushed = new WeakSet<Element>()

function loadScript(client: string) {
  if (adScriptLoaded()) return
  const s = document.createElement('script')
  s.async = true
  s.crossOrigin = 'anonymous'
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`
  document.head.appendChild(s)
}

export default function AdRail({ pathname }: { pathname: string }) {
  const [consent, setConsent] = useState<AdConsent | null>(() => getAdConsent())
  const [wide, setWide] = useState<boolean>(() => isWideViewport())
  const insRef = useRef<HTMLModElement>(null)

  useEffect(() => {
    // Aynı sekme: rıza olayı. Geri alma burada yeniden yükleme TETİKLEMEZ (bant açılır).
    const sync = () => setConsent(getAdConsent())
    // Başka sekme: rıza kalktıysa ve betik bu sekmede yüklüyse bellekten atmak için yenile.
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== AD_CONSENT_KEY) return
      const c = getAdConsent()
      setConsent(c)
      if (c !== 'granted' && adScriptLoaded()) window.location.reload()
    }
    window.addEventListener(AD_CONSENT_EVENT, sync)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(AD_CONSENT_EVENT, sync)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(AD_VIEWPORT_QUERY)
    const onChange = () => setWide(mq.matches)
    onChange()
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  // İçerik sinyali: reklam yalnız içeriği yüklenmiş sayfada istenir.
  const contentPath = useSyncExternalStore(subscribeAdContent, getAdContentPath, () => null)
  // Bu yol için istek yapıldı mı? Yapıldıysa genişlik değişimi <ins>'i kaldırmaz/yeniden oluşturmaz
  // (kullanıcı isteği olmayan yenileme yasağı: support.google.com/adsense/answer/1346295).
  const [servedPath, setServedPath] = useState<string | null>(null)
  if (servedPath !== null && servedPath !== pathname) setServedPath(null)
  // Tek ziyaret = tek istek: istek yapıldıktan sonra uygunluk kaybolursa (rıza geri alındı) bu yol
  // ziyareti "harcanmış" sayılır; rıza yeniden verilse de aynı yolda yeni <ins>/push olmaz.
  const [spentPath, setSpentPath] = useState<string | null>(null)
  if (spentPath !== null && spentPath !== pathname) setSpentPath(null)
  const eligible = shouldShowAds({ pathname, consent }) && hasAdContent(pathname, contentPath)
  if (servedPath === pathname && !eligible && spentPath !== pathname) setSpentPath(pathname)
  // Geniş ekran koşulu yalnız İLK isteği kapılar; sonrasında genişliği CSS (hidden 2xl:block) yönetir.
  const show = eligible && spentPath !== pathname && (wide || servedPath === pathname)
  const client = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined
  const slot = import.meta.env.VITE_ADSENSE_SLOT_RAIL as string | undefined

  useEffect(() => {
    const ins = insRef.current
    if (!show || !client || !ins) return
    if (pushed.has(ins)) {
      setServedPath(pathname)
      return
    }
    // Gizli (display:none) <ins>'e asla push yapılmaz: ilk istek yalnız görünür genişlikte.
    if (!wide) return
    // Bayat durum koruması: yüklemeden hemen önce depolamadaki rızayı yeniden oku.
    const fresh = getAdConsent()
    if (fresh !== 'granted') {
      setConsent(fresh)
      return
    }
    pushed.add(ins)
    setServedPath(pathname)
    loadScript(client)
    const q: AdsByGoogle = (window.adsbygoogle = window.adsbygoogle || [])
    q.requestNonPersonalizedAds = 1
    try {
      q.push({})
    } catch (e) {
      console.warn('[ads] reklam isteği başarısız:', e instanceof Error ? e.message : e)
    }
  }, [show, pathname, client, wide])

  if (!show) return null

  return (
    <aside aria-label="Reklam" className="hidden 2xl:block shrink-0">
      <div className="sticky top-24" style={{ width: 160 }}>
        <div className="text-[10px] uppercase tracking-wide text-slate-500 mb-1">Reklam</div>
        <div style={{ width: 160, minHeight: 600 }}>
          <ins
            key={pathname}
            ref={insRef}
            className="adsbygoogle"
            data-ad-client={client}
            data-ad-slot={slot}
            data-tag-for-age-treatment={AD_AGE_TREATMENT}
            style={{ display: 'inline-block', width: 160, height: 600 }}
          />
        </div>
      </div>
    </aside>
  )
}
