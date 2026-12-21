import { useState, useEffect } from 'react'
import { Bell, BellRing, Loader2, X } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { track } from '../lib/analytics'

const LS_ON = 'unisense_push_on'
const LS_DISMISS = 'unisense_push_dismiss'
const lsOnKey = (uid: string) => `${LS_ON}_${uid}`

export default function PushOptIn() {
  const { user } = useAuth()
  const [avail, setAvail] = useState(false)
  const [state, setState] = useState<'idle' | 'on' | 'denied' | 'loading'>('idle')
  const [dismissed, setDismissed] = useState(() => !!localStorage.getItem(LS_DISMISS))

  useEffect(() => {
    let live = true
    // IE-045: firestore-push dinamik import; reddedilirse avail=false kalır (kart görünmez).
    import('@/services/firestore-push').then((m) => m.pushAvailable()).then((a) => { if (live) setAvail(a) }).catch(() => {})
    if (typeof Notification !== 'undefined') {
      if (user?.uid && Notification.permission === 'granted' && localStorage.getItem(lsOnKey(user.uid))) setState('on')
      else if (Notification.permission === 'denied') setState('denied')
      else setState('idle')
    } else {
      setState('idle')
    }
    return () => { live = false }
  }, [user?.uid])

  if (!user || !avail) return null
  if (state !== 'on' && dismissed) return null

  async function ac() {
    setState('loading')
    try {
      const m = await import('@/services/firestore-push')
      const r = await m.enablePush(user!.uid)
      if (r.ok) { localStorage.setItem(lsOnKey(user!.uid), '1'); setState('on'); track('push_acildi') }
      else if (r.reason === 'denied') setState('denied')
      else setState('idle')
    } catch { setState('idle') }
  }
  async function kapat() {
    // IE-045: import reddi de aynı .catch'e düşer; localStorage temizliği ve setState aynen devam eder.
    await import('@/services/firestore-push').then((m) => m.disablePush(user!.uid)).catch(() => {})
    localStorage.removeItem(lsOnKey(user!.uid))
    setState('idle')
  }
  function dismiss() { localStorage.setItem(LS_DISMISS, '1'); setDismissed(true) }

  if (state === 'on') {
    return (
      <div className="card !py-2.5 flex items-center justify-between gap-3">
        <div className="text-sm text-emerald-300 flex items-center gap-2">
          <BellRing size={16} /> Günlük hatırlatma açık — serini korumak için dürteceğiz 🔥
        </div>
        <button onClick={kapat} className="text-[11px] text-slate-500 hover:text-rose-300">kapat</button>
      </div>
    )
  }

  return (
    <div className="card !py-3 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-white flex items-center gap-2">
          <Bell size={16} className="text-accent-300" /> Günlük hatırlatma
        </div>
        <p className="text-[12px] text-slate-400 mt-0.5">
          {state === 'denied'
            ? 'Bildirim izni tarayıcıda kapalı — açmak için site ayarlarından izin ver.'
            : 'Çalışmayı unutma diye her gün nazik bir hatırlatma gönderelim. Serini korur.'}
        </p>
      </div>
      {state !== 'denied' && (
        <div className="flex items-center gap-1 shrink-0">
          <button onClick={ac} disabled={state === 'loading'}
            className="btn-primary text-xs inline-flex items-center gap-1.5 disabled:opacity-50">
            {state === 'loading' ? <Loader2 size={13} className="animate-spin" /> : <Bell size={13} />} Aç
          </button>
          <button onClick={dismiss} title="Şimdilik değil" className="text-slate-600 hover:text-white p-1"><X size={14} /></button>
        </div>
      )}
    </div>
  )
}