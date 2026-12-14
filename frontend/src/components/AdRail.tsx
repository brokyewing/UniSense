import { useEffect, useRef, useState } from 'react'
import {
  AD_CONSENT_EVENT,
  AD_CONSENT_KEY,
  AD_VIEWPORT_QUERY,
  adScriptLoaded,
  getAdConsent,
  isWideViewport,
  shouldShowAds,
  type AdConsent,
} from '../lib/ads'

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

  const show = shouldShowAds({ pathname, consent }) && wide
  const client = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined
  const slot = import.meta.env.VITE_ADSENSE_SLOT_RAIL as string | undefined

  useEffect(() => {
    const ins = insRef.current
    if (!show || !client || !ins || pushed.has(ins)) return
    // Bayat durum koruması: yüklemeden hemen önce depolamadaki rızayı yeniden oku.
    const fresh = getAdConsent()
    if (fresh !== 'granted') {
      setConsent(fresh)
      return
    }
    pushed.add(ins)
    loadScript(client)
    const q: AdsByGoogle = (window.adsbygoogle = window.adsbygoogle || [])
    q.requestNonPersonalizedAds = 1
    try {
      q.push({})
    } catch (e) {
      console.warn('[ads] reklam isteği başarısız:', e instanceof Error ? e.message : e)
    }
  }, [show, pathname, client])

  if (!show) return null

  return (
    <aside aria-label="Reklam" className="shrink-0">
      <div className="sticky top-24" style={{ width: 160 }}>
        <div className="text-[10px] uppercase tracking-wide text-slate-500 mb-1">Reklam</div>
        <div style={{ width: 160, minHeight: 600 }}>
          <ins
            key={pathname}
            ref={insRef}
            className="adsbygoogle"
            data-ad-client={client}
            data-ad-slot={slot}
            style={{ display: 'inline-block', width: 160, height: 600 }}
          />
        </div>
      </div>
    </aside>
  )
}
