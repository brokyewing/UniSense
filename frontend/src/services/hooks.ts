/**
 * Custom Hooks — yaygın pattern'leri soyutlar.
 * Search.jsx, Recommend.jsx, Calisma.jsx'deki tekrar eden mantığı merkezileştirir.
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { track } from '../lib/analytics'
import { tasimaGerekli, damgala } from '../lib/bulutTasima'
import { FIRESTORE_COLLECTIONS, TERCIH_LIMITS } from './constants'

// IE-044: Firestore modülleri statik import edilmez; her hook kendi effect/aksiyonu
// içinde dinamik `import()` ile yükler. Böylece bu hook'ları kullanan sayfa chunk'larına
// Firebase (firestore+auth+storage+messaging) bulaşmaz; Firebase yalnız girişli çağrıda yüklenir.

function safeReadLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : fallback
  } catch {
    return fallback
  }
}

function safeWriteLS(key: string, val: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(val))
  } catch { /* noop */ }
}

// === Tercih Listesi Hooks ===

/**
 * YKS Tercih Listesi — canlı izleme + ekleme/çıkarma helper'ları.
 * @returns { tercihIds: Set, add: fn, remove: fn, busyCode: string, setBusyCode: fn }
 */
export function useTercihList() {
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState(new Set())
  const [busyCode, setBusyCode] = useState<any>(null)

  useEffect(() => {
    if (!user) { setTercihIds(new Set()); return }
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchTercihList(user.uid, (items) =>
        setTercihIds(new Set(items.map(i => String(i.department_code || i.id))))
      )
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { tercihIds, busyCode, setBusyCode }
}

export function useDgsTercih() {
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState(new Set())
  const [busyCode, setBusyCode] = useState<any>(null)

  useEffect(() => {
    if (!user) { setTercihIds(new Set()); return }
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchDgsTercih(user.uid, (items) =>
        setTercihIds(new Set(items.map(i => String(i.department_code))))
      )
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { tercihIds, busyCode, setBusyCode }
}

export function useKpssTercih() {
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState(new Set())
  const [busyCode, setBusyCode] = useState<any>(null)

  useEffect(() => {
    if (!user) { setTercihIds(new Set()); return }
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchKpssTercih(user.uid, (items) =>
        setTercihIds(new Set(items.map(i => String(i.kadro_kodu))))
      )
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { tercihIds, busyCode, setBusyCode }
}

export function useLgsTercih() {
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState(new Set())

  useEffect(() => {
    if (!user) { setTercihIds(new Set()); return }
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchLgsTercih(user.uid, (items) =>
        setTercihIds(new Set(items.map(i => String(i.okul || i.id))))
      )
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { tercihIds }
}

export function useUzmanlikTercih(sinav: any) {
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState(new Set())

  useEffect(() => {
    if (!user) { setTercihIds(new Set()); return }
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchUzmanlikTercih(user.uid, sinav, (items) =>
        setTercihIds(new Set(items.map(i => String(i.kod || i.id))))
      )
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user, sinav])

  return { tercihIds }
}

// === Çalışma Takibi Hooks ===

const VALID_KONU_EXAMS = new Set(['YKS', 'KPSS', 'DGS', 'LGS'])

async function migrateArrayToCloud(
  lsKey: string,
  uid: string,
  cloudRows: any[],
  migratedRef: { current: Record<string, boolean> },
  limitCount: number,
  sanitize: (item: any) => Record<string, any>,
  addFn: (uid: string, docData: any) => Promise<any>,
): Promise<boolean> {
  const localArr = safeReadLS<any[]>(lsKey, [])
  if (!Array.isArray(localArr) || !tasimaGerekli(lsKey, cloudRows.length === 0, localArr.length > 0)) {
    return false
  }
  if (migratedRef.current[lsKey]) return true
  migratedRef.current[lsKey] = true
  const slice = localArr.slice(0, limitCount)
  const results = await Promise.allSettled(slice.map((item) => addFn(uid, sanitize(item))))
  const failed = slice.filter((_: any, i: number) => results[i]?.status === 'rejected')
  if (failed.length === 0) {
    damgala(lsKey, uid)
  } else {
    safeWriteLS(lsKey, failed)
    migratedRef.current[lsKey] = false
  }
  return true
}

export function useKonuIlerleme(sinav: any) {
  const { user } = useAuth()
  const [checked, setChecked] = useState<any>({})
  const [loading, setLoading] = useState(true)
  const migratedRef = useRef<Record<string, boolean>>({})

  useEffect(() => {
    const lsKey = sinav ? 'unisense_konu_v1_' + sinav : ''
    if (!user) {
      setChecked(lsKey ? safeReadLS<Record<string, boolean>>(lsKey, {}) : {})
      setLoading(false)
      return
    }
    if (!sinav) { setChecked({}); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-study').then((m) => {
      if (iptal) return
      unsub = m.watchKonuIlerleme(user.uid, sinav, (data) => {
        const cloudObj = data && typeof data === 'object' ? data : {}
        const localObj = safeReadLS<Record<string, boolean>>(lsKey, {})
        if (
          VALID_KONU_EXAMS.has(sinav) &&
          !migratedRef.current[lsKey] &&
          tasimaGerekli(lsKey, Object.keys(cloudObj).length === 0, Object.keys(localObj).length > 0)
        ) {
          migratedRef.current[lsKey] = true
          setChecked(localObj)
          setLoading(false)
          m.setKonuIlerleme(user.uid, sinav, localObj)
            .then(() => damgala(lsKey, user.uid))
            .catch(() => { migratedRef.current[lsKey] = false })
          return
        }
        setChecked(cloudObj)
        safeWriteLS(lsKey, cloudObj)
        damgala(lsKey, user.uid)
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user, sinav])

  return { checked, loading, setChecked }
}

export function useDenemeler(sinav: any) {
  const { user } = useAuth()
  const [denemeler, setDenemeler] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const migratedRef = useRef<Record<string, boolean>>({})

  useEffect(() => {
    const lsKey = sinav ? 'unisense_deneme_' + sinav : ''
    if (!user) {
      setDenemeler(lsKey ? safeReadLS<any[]>(lsKey, []) : [])
      setLoading(false)
      return
    }
    if (!sinav) { setDenemeler([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-study').then((m) => {
      if (iptal) return
      unsub = m.watchDenemeler(user.uid, sinav, (data) => {
        const rows = Array.isArray(data) ? data : []
        if (rows.length === 0 && tasimaGerekli(lsKey, true, safeReadLS<any[]>(lsKey, []).length > 0)) {
          const localArr = safeReadLS<any[]>(lsKey, [])
          setDenemeler(localArr)
          setLoading(false)
          void migrateArrayToCloud(
            lsKey,
            user.uid,
            rows,
            migratedRef,
            50,
            (d) => {
              const { id: _id, createdAt: _ca, type: rawType, ...rest } = d || {}
              const clean: Record<string, any> = {
                ...rest,
                sinav: String(d?.sinav || sinav).slice(0, 8),
                tarih: String(d?.tarih || new Date().toISOString().slice(0, 10)).slice(0, 20),
              }
              if (rawType && String(rawType).trim()) clean.type = String(rawType).slice(0, 8)
              if (clean.ad != null) clean.ad = String(clean.ad).slice(0, 120)
              return clean
            },
            (uid, data) => m.addDeneme(uid, data),
          )
          return
        }
        setDenemeler(rows)
        safeWriteLS(lsKey, rows)
        damgala(lsKey, user.uid)
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user, sinav])

  return { denemeler, loading, setDenemeler }
}

export function useSoruKayit(sinav: any) {
  const { user } = useAuth()
  const [kayitlar, setKayitlar] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const migratedRef = useRef<Record<string, boolean>>({})

  useEffect(() => {
    const lsKey = sinav ? 'unisense_soru_' + sinav : ''
    if (!user) {
      setKayitlar(lsKey ? safeReadLS<any[]>(lsKey, []) : [])
      setLoading(false)
      return
    }
    if (!sinav) { setKayitlar([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-study').then((m) => {
      if (iptal) return
      unsub = m.watchSoruKayit(user.uid, sinav, (data) => {
        const rows = Array.isArray(data) ? data : []
        if (rows.length === 0 && tasimaGerekli(lsKey, true, safeReadLS<any[]>(lsKey, []).length > 0)) {
          const localArr = safeReadLS<any[]>(lsKey, [])
          setKayitlar(localArr)
          setLoading(false)
          void migrateArrayToCloud(
            lsKey,
            user.uid,
            rows,
            migratedRef,
            100,
            (s) => ({
              sinav: String(s?.sinav || sinav).slice(0, 8),
              ders: String(s?.ders || 'Genel').slice(0, 60),
              konu: String(s?.konu || 'Genel').slice(0, 120),
              cozulen: Number(s?.cozulen) || 0,
              dogru: Number(s?.dogru) || 0,
              tarih: String(s?.tarih || new Date().toISOString().slice(0, 10)).slice(0, 20),
            }),
            (uid, data) => m.addSoruKayit(uid, data),
          )
          return
        }
        setKayitlar(rows)
        safeWriteLS(lsKey, rows)
        damgala(lsKey, user.uid)
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user, sinav])

  return { kayitlar, loading, setKayitlar }
}

export function useYanlislar() {
  const { user } = useAuth()
  const [yanlislar, setYanlislar] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setYanlislar([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-study').then((m) => {
      if (iptal) return
      unsub = m.watchYanlislar(user.uid, (data) => {
        setYanlislar(data || [])
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { yanlislar, loading }
}

export function useNotlar() {
  const { user } = useAuth()
  const [notlar, setNotlar] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setNotlar([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-study').then((m) => {
      if (iptal) return
      unsub = m.watchNotlar(user.uid, (data) => {
        setNotlar(data || [])
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { notlar, loading }
}

export function useKartlar() {
  const { user } = useAuth()
  const [kartlar, setKartlar] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setKartlar([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-study').then((m) => {
      if (iptal) return
      unsub = m.watchKartlar(user.uid, (data) => {
        setKartlar(data || [])
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { kartlar, loading }
}

// === Planlayıcı Hooks ===

export function usePlanGorevler(hafta: any) {
  const { user } = useAuth()
  const [gorevler, setGorevler] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const migratedRef = useRef<Record<string, boolean>>({})

  useEffect(() => {
    const lsKey = hafta ? 'unisense_plan_' + hafta : ''
    if (!user) {
      setGorevler(lsKey ? safeReadLS<any[]>(lsKey, []) : [])
      setLoading(false)
      return
    }
    if (!hafta) { setGorevler([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-plan').then((m) => {
      if (iptal) return
      unsub = m.watchPlanGorevler(user.uid, hafta, (data) => {
        if (data === null) {
          setLoading(false)
          return
        }
        const rows = Array.isArray(data) ? data : []
        const localTasks = safeReadLS<any[]>(lsKey, [])
        if (
          !migratedRef.current[lsKey] &&
          tasimaGerekli(lsKey, rows.length === 0, Array.isArray(localTasks) && localTasks.length > 0)
        ) {
          migratedRef.current[lsKey] = true
          setGorevler(localTasks)
          setLoading(false)
          m.addPlanGorevler(user.uid, localTasks.slice(0, 100))
            .then(() => damgala(lsKey, user.uid))
            .catch(() => { migratedRef.current[lsKey] = false })
          return
        }
        setGorevler(rows)
        safeWriteLS(lsKey, rows)
        damgala(lsKey, user.uid)
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user, hafta])

  return { gorevler, loading, setGorevler }
}

// === Chat Session Hooks ===

export function useSessions() {
  const { user } = useAuth()
  const [sessions, setSessions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setSessions([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-push').then((m) => {
      if (iptal) return
      unsub = m.watchSessions(user.uid, (data) => {
        setSessions(data || [])
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user])

  return { sessions, loading }
}

export function useSessionMessages(sessionId: any) {
  const { user } = useAuth()
  const [messages, setMessages] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user || !sessionId) { setMessages([]); setLoading(false); return }
    setLoading(true)
    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-push').then((m) => {
      if (iptal) return
      unsub = m.watchSessionMessages(user.uid, sessionId, (data) => {
        setMessages(data || [])
        setLoading(false)
      })
    }).catch(() => { if (!iptal) setLoading(false) })
    return () => { iptal = true; unsub?.() }
  }, [user, sessionId])

  return { messages, loading }
}

// === Generic Subcollection Hook ===

/**
 * Herhangi bir alt koleksiyonu izlemek için jenerik hook.
 * @param {string} subcollection - koleksiyon adı (constants'tan)
 * @param {Object} options - { where, orderBy, limit }
 * @returns { data, loading, error }
 */
export function useSubcollection(subcollection: string, options: any = {}) {
  const { user } = useAuth()
  const [data, setData] = useState(options.where ? [] : {})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<any>(null)

  useEffect(() => {
    if (!user) { setData(options.where ? [] : {}); setLoading(false); return }
    setLoading(true)
    setError(null)

    let iptal = false
    let unsub: (() => void) | undefined
    import('./firestore-core').then((m) => {
      if (iptal) return
      unsub = m.watchSubcollection(user.uid, subcollection, (items) => {
        if (items === null) { setError(new Error('İzin hatası / offline')); setData(options.where ? [] : {}) }
        else { setData(items); setError(null) }
        setLoading(false)
      }, options)
    }).catch(() => { if (!iptal) setLoading(false) })

    return () => { iptal = true; unsub?.(); setLoading(false) }
  }, [user, subcollection, JSON.stringify(options)])

  return { data, loading, error }
}

// === Debounced Search / Input Hook ===

export function useDebounce(value: any, delay = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(id)
  }, [value, delay])
  return debounced
}

// === LocalStorage Sync Hook ===

export function useLocalStorage(key: any, initialValue: any) {
  const [value, setValue] = useState(() => {
    try { const item = localStorage.getItem(key); return item ? JSON.parse(item) : initialValue } catch { return initialValue }
  })

  const setStoredValue = useCallback((newValue: any) => {
    try { const val = newValue instanceof Function ? newValue(value) : newValue; setValue(val); localStorage.setItem(key, JSON.stringify(val)) } catch {}
  }, [key, value])

  return [value, setStoredValue]
}

// === SessionStorage Hook ===

export function useSessionStorage(key: any, initialValue: any) {
  const [value, setValue] = useState(() => {
    try { const item = sessionStorage.getItem(key); return item ? JSON.parse(item) : initialValue } catch { return initialValue }
  })

  const setStoredValue = useCallback((newValue: any) => {
    try { const val = newValue instanceof Function ? newValue(value) : newValue; setValue(val); sessionStorage.setItem(key, JSON.stringify(val)) } catch {}
  }, [key, value])

  return [value, setStoredValue]
}

// === Toast / Notification Hook ===

export function useToast() {
  const [toasts, setToasts] = useState<any[]>([])

  const show = useCallback((message: any, { type = 'info', duration = 3000 }: any = {}) => {
    const id = Date.now() + Math.random()
    setToasts(prev => [...prev, { id, message, type }])
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), duration)
    return id
  }, [])

  const dismiss = useCallback((id: any) => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  return { toasts, show, dismiss }
}

// === Async Operation Hook (loading/error state management) ===

export function useAsync(asyncFn: any) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<any>(null)
  const [data, setData] = useState<any>(null)

  const execute = useCallback(async (...args: any[]) => {
    setLoading(true)
    setError(null)
    try { const result = await asyncFn(...args); setData(result); return result } catch (e) { setError(e); throw e } finally { setLoading(false) }
  }, [asyncFn])

  return { execute, loading, error, data, setData, setError }
}

// === Intersection Observer Hook (lazy load, infinite scroll) ===

export function useIntersectionObserver(ref: any, options: any = {}) {
  const [isIntersecting, setIsIntersecting] = useState(false)

  useEffect(() => {
    if (!ref.current) return
    const observer = new IntersectionObserver(([entry]) => setIsIntersecting(entry.isIntersecting), options)
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [ref, options])

  return isIntersecting
}

// === Media Query Hook ===

export function useMediaQuery(query: any) {
  const [matches, setMatches] = useState(false)

  useEffect(() => {
    const media = window.matchMedia(query)
    if (media.matches !== matches) setMatches(media.matches)
    const listener = (e: any) => setMatches(e.matches)
    media.addEventListener('change', listener)
    return () => media.removeEventListener('change', listener)
  }, [matches, query])

  return matches
}

// === Plan Config Hook ===

export function usePlanConfig() {
  const { user } = useAuth()
  const [config, setConfig] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const lsKey = 'unisense_plan_cfg'
    if (!user) {
      setConfig(safeReadLS<any>(lsKey, null))
      setLoading(false)
      return
    }
    let iptal = false
    setLoading(true)
    import('./firestore-plan').then((m) => {
      if (iptal) return
      return m.getPlanConfig(user.uid).then((c) => {
        if (iptal) return
        if (c) {
          setConfig(c)
          safeWriteLS(lsKey, c)
          damgala(lsKey, user.uid)
        } else {
          const localCfg = safeReadLS<any>(lsKey, null)
          if (localCfg && tasimaGerekli(lsKey, true, Boolean(localCfg?.kuruldu))) {
            const { updatedAt: _u, ...cleanCfg } = localCfg
            setConfig(cleanCfg)
            m.setPlanConfig(user.uid, cleanCfg)
              .then(() => damgala(lsKey, user.uid))
              .catch(() => {})
          } else {
            setConfig(null)
          }
        }
        setLoading(false)
      })
    }).catch(() => {
      if (!iptal) {
        setConfig(null)
        setLoading(false)
      }
    })
    return () => { iptal = true }
  }, [user])

  const updateConfig = useCallback(async (cfg: any) => {
    const lsKey = 'unisense_plan_cfg'
    if (!user) {
      const next = { ...(config || {}), ...cfg }
      safeWriteLS(lsKey, next)
      setConfig(next)
      return
    }
    await (await import('./firestore-plan')).setPlanConfig(user.uid, cfg)
    setConfig((prev: any) => {
      const next = { ...prev, ...cfg }
      safeWriteLS(lsKey, next)
      damgala(lsKey, user.uid)
      return next
    })
  }, [user, config])

  return { config, loading, updateConfig }
}

// === Istatistik Hook (Pano) ===

export function useIstatistik() {
  const { user } = useAuth()
  const [stats, setStats] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  const yukle = useCallback(async () => {
    setLoading(true)
    try {
      const m = await import('./firestore-plan')
      if (!user) { setStats(m.guestStats()); return }
      setStats(await m.getIstatistik(user.uid))
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => { yukle() }, [yukle])

  return { stats, loading, yukle }
}

// === Pomodoro Hook (Pano) ===

export function usePomodoro() {
  const { user } = useAuth()
  const [mod, setMod] = useState('odak')
  const [kalan, setKalan] = useState(25 * 60)
  const [calisiyor, setCalisiyor] = useState(false)
  const [ders, setDers] = useState('')
  const [toast, setToast] = useState('')

  const ODAK = 25 * 60
  const MOLA = 5 * 60

  const bitisRef = useRef<any>(null)

  const yukle = useCallback(async () => {
    if (user) {
      const { getIstatistik } = await import('@/services/firestore-plan')
      const s = await getIstatistik(user.uid)
    }
  }, [user])

  useEffect(() => {
    if (!calisiyor) { bitisRef.current = null; return }
    bitisRef.current = Date.now() + kalan * 1000
    const t = setInterval(() => setKalan(Math.max(0, Math.round(((bitisRef.current || 0) - Date.now()) / 1000))), 1000)
    return () => clearInterval(t)
  }, [calisiyor])

  useEffect(() => {
    if (kalan !== 0 || !calisiyor) return
    setCalisiyor(false)
    if (mod === 'odak') {
      const dk = 25
      if (user) import('./firestore-plan').then((m) => m.sureEkle(user.uid, dk, ders.trim())).catch(() => {})
      else {
        // guest sureEkle - no-op for now
      }
      import('./firestore-plan').then((m) => m.recordActivity(user?.uid ?? null)).catch(() => {})
      setToast('🎉 25 dk odak tamam! Kısa mola.')
      setTimeout(() => setToast(''), 2500)
      setMod('mola'); setKalan(5 * 60)
    } else {
      setMod('odak'); setKalan(25 * 60)
    }
  }, [kalan, calisiyor, mod, ders, user])

  const sifirla = () => { setCalisiyor(false); setKalan(mod === 'odak' ? 25 * 60 : 5 * 60) }
  const modDegis = (m: any) => { setCalisiyor(false); setMod(m); setKalan(m === 'odak' ? 25 * 60 : 5 * 60) }

  return { mod, kalan, calisiyor, ders, setDers, setCalisiyor, modDegis, sifirla, toast, setToast }
}

// === Email Reminders Hook ===

export function useEmailReminders() {
  const { user } = useAuth()
  const [emailOn, setEmailOn] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setEmailOn(false); setLoading(false); return }
    import('@/services/firestore-core').then(m => m.getUserProfile(user.uid)).then((p) => { setEmailOn(!!p?.emailReminders); setLoading(false) }).catch(() => { setEmailOn(false); setLoading(false) })
  }, [user])

  const toggle = useCallback(async () => {
    if (!user) return
    const v = !emailOn
    setEmailOn(v)
    // IE-045: import reddinde de eski değere dön (aşağıdaki .catch ile aynı davranış).
    let m
    try {
      m = await import('./firestore-push')
    } catch {
      setEmailOn(!v)
      return
    }
    await m.setEmailReminders(user.uid, v).catch(() => setEmailOn(!v))
  }, [user, emailOn])

  return { emailOn, loading, toggle }
}

// === Analytics Hook ===

export function useAnalytics() {
  const logEvent = useCallback((eventType: any, page: any, metadata: any = {}) => {
    track(eventType, { page, ...metadata })
  }, [])
  return { logEvent }
}

// === User Profile Hook ===

export function useUserProfile() {
  const { user } = useAuth()
  const [profile, setProfile] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) { setProfile(null); setLoading(false); return }
    setLoading(true)
    import('@/services/firestore-core').then(m => m.getUserProfile(user.uid)).then((p) => { setProfile(p); setLoading(false) }).catch(() => { setProfile(null); setLoading(false) })
  }, [user])

  return { profile, loading }
}