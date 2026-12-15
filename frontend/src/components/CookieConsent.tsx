import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AD_CONSENT_EVENT,
  AD_CONSENT_KEY,
  AD_CONSENT_OPEN_EVENT,
  AD_VIEWPORT_QUERY,
  adScriptLoaded,
  getAdConsent,
  inlineAdConfigured,
  isAdRoute,
  isWideViewport,
  setAdConsent,
  shouldAskConsent,
  type AdConsent,
} from '../lib/ads'

const BTN =
  'btn-ghost min-w-[6rem] flex-1 sm:flex-none text-center px-4 py-2 text-sm font-medium border border-white/10 rounded-xl'

export default function CookieConsent({ pathname }: { pathname: string }) {
  const [consent, setConsent] = useState<AdConsent | null>(() => getAdConsent())
  const [wide, setWide] = useState<boolean>(() => isWideViewport())
  const [forced, setForced] = useState(false)
  // Kalıcı kayıt yazılamadıysa (gizli mod) bant bu oturum için kapanır; rıza sayılmaz.
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    const sync = () => setConsent(getAdConsent())
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== AD_CONSENT_KEY) return
      const c = getAdConsent()
      setConsent(c)
      // Başka sekmede seçim yapıldı: bu sekmede zorla açılmış bant kapanır.
      if (c !== null) setForced(false)
      // Başka sekmede rıza geri alındı: bu oturumda kapatılmış bant yeniden görünebilir.
      else setDismissed(false)
    }
    const open = () => {
      setDismissed(false)
      setForced(true)
    }
    window.addEventListener(AD_CONSENT_EVENT, sync)
    window.addEventListener('storage', onStorage)
    window.addEventListener(AD_CONSENT_OPEN_EVENT, open)
    return () => {
      window.removeEventListener(AD_CONSENT_EVENT, sync)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener(AD_CONSENT_OPEN_EVENT, open)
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

  if (dismissed || !shouldAskConsent(consent)) return null
  // Yalnız reklam gerçekten gösterilebilecekse sor; "Çerez tercihleri" tıklaması istisna.
  // Ray (geniş ekran) ya da içerik içi yuva (diğer ekranlar) gerçekten çıkabiliyorsa sor.
  if (!forced && !(isAdRoute(pathname) && (wide || inlineAdConfigured()))) return null

  const choose = (status: AdConsent) => {
    const persisted = setAdConsent(status)
    setForced(false)
    if (!persisted) setDismissed(true)
    // Reddedildi ve Google betiği bu sayfada yüklü: bellekten atmak için yenile.
    if (status === 'denied' && adScriptLoaded()) window.location.reload()
  }

  return (
    <div
      role="dialog"
      aria-label="Reklam çerezi tercihi"
      className="fixed bottom-0 inset-x-0 z-[60] p-2 sm:p-4 pointer-events-none"
    >
      {/* Telefonda kompakt: küçük metin, dar dolgu; iki düğme eş genişlikte yan yana. Tam ekran katman yok. */}
      <div className="glass card pointer-events-auto max-w-3xl mx-auto !p-3 sm:!p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <p className="text-xs sm:text-sm leading-snug text-slate-200 flex-1">
          Bu sitede Google AdSense ile kişiselleştirilmemiş reklam gösterebilmemiz için reklam
          çerezlerine izin vermen gerekir. Reddedersen site aynı şekilde çalışır, yalnız reklam
          gösterilmez.{' '}
          <Link to="/gizlilik" className="text-accent-400 hover:underline">
            Gizlilik politikası
          </Link>
        </p>
        <div className="flex gap-2 sm:shrink-0">
          <button type="button" className={BTN} onClick={() => choose('granted')}>
            Kabul et
          </button>
          <button type="button" className={BTN} onClick={() => choose('denied')}>
            Reddet
          </button>
        </div>
      </div>
    </div>
  )
}
