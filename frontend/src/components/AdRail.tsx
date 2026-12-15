import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  AD_AGE_TREATMENT,
  AD_CONSENT_EVENT,
  AD_CONSENT_KEY,
  AD_VIEWPORT_QUERY,
  adScriptLoaded,
  adsConfigured,
  getAdConsent,
  isWideViewport,
  shouldShowAds,
  type AdConsent,
} from '../lib/ads'
import {
  adPushed,
  adServedByOther,
  getAdContentPath,
  getAdServed,
  hasAdContent,
  requestAd,
  subscribeAdContent,
} from '../lib/adContent'

export default function AdRail({ pathname }: { pathname: string }) {
  // Dış koruma: bayrak kapalıyken iç bileşen bağlanmaz (dinleyici/abonelik kaydı yok).
  if (!adsConfigured()) return null
  return <AdRailBody pathname={pathname} />
}

function AdRailBody({ pathname }: { pathname: string }) {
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
  const consentOk = shouldShowAds({ pathname, consent })
  const contentReady = hasAdContent(pathname, contentPath)
  const eligible = consentOk && contentReady
  if (servedPath === pathname && !eligible && spentPath !== pathname) setSpentPath(pathname)
  // Bu yol ziyaretinde yuva (AdInline) istek yaptıysa ray görünmez ve istemez (toplam en fazla 1).
  const served = useSyncExternalStore(subscribeAdContent, getAdServed, () => null)
  const otherServed = adServedByOther(served, pathname, 'rail')
  // Geniş ekran koşulu yalnız İLK isteği kapılar; sonrasında genişliği CSS (hidden 2xl:block) yönetir.
  // `open`: ray bu yol ziyaretinde çıkabilir (içerik hazır olmasa da). Sütun ilk render'dan itibaren
  // ayrılır; içerik "yükleniyor" iken boş yer tutucu olur, içerik gelince sağa kayma (CLS) olmaz.
  const open = consentOk && spentPath !== pathname && !otherServed && (wide || servedPath === pathname)
  const show = open && contentReady // <ins> ve push yalnız içerik hazırken
  const placeholder = open && !contentReady
  const client = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined
  const slot = import.meta.env.VITE_ADSENSE_SLOT_RAIL as string | undefined

  useEffect(() => {
    const ins = insRef.current
    if (!show || !client || !ins) return
    if (adPushed(ins)) {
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
    // Ortak yükleyici: yol ziyaretinde başka istek yapıldıysa (yuva) false döner, ray istemez.
    if (requestAd(client, ins, pathname, 'rail')) setServedPath(pathname)
  }, [show, pathname, client, wide])

  // Yer tutucu: etiket ve <ins> yok, istek yok; yalnız 160 px'lik sütun (404/hata durumunda boş kalır).
  if (placeholder) {
    return (
      <aside
        aria-hidden="true"
        data-ad-rail-placeholder=""
        className="hidden 2xl:block shrink-0"
        style={{ width: 160 }}
      />
    )
  }
  if (!show) return null

  return (
    <aside aria-label="Reklam" className="hidden 2xl:block shrink-0" style={{ width: 160 }}>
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
