import { useState, useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Loader2, School, Info, ExternalLink, MapPin, Users, Search, ShieldCheck, Target, Rocket, ArrowLeft, ArrowRight } from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import Seo from '../components/Seo'
import { apiFetch } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import { useUserProfile } from '@/services/hooks'
// IE-046: lgsTercihKey saf lib'de; firestore-prefs yalnız dinamik import() ile yüklenir.
import { lgsTercihKey } from '../lib/lgsTercihKey'
import { MAX_LGS_TERCIH } from '@/services/constants'
import { TERCIH_YILI } from '../lib/donem'
import { trTitleCase } from '../lib/trFormat'
import { lgsCityTitle, clampDesc, ilAdiFromSlug } from '../lib/seoTitle'

const TUR_STIL = {
  fen:            { label: 'Fen',            cls: 'bg-blue-500/15 text-blue-300 border-blue-500/30' },
  anadolu:        { label: 'Anadolu',        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30' },
  sosyal:         { label: 'Sosyal Bil.',    cls: 'bg-violet-500/15 text-violet-300 border-violet-500/30' },
  imam_hatip:     { label: 'İmam Hatip',     cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  meslek:         { label: 'Meslek',         cls: 'bg-slate-500/15 text-slate-300 border-slate-500/30' },
  guzel_sanatlar: { label: 'Güzel San.',     cls: 'bg-pink-500/15 text-pink-300 border-pink-500/30' },
  spor:           { label: 'Spor',           cls: 'bg-orange-500/15 text-orange-300 border-orange-500/30' },
  diger:          { label: 'Diğer',          cls: 'bg-slate-500/15 text-slate-400 border-slate-500/30' },
}

// Filtre için ana türler
const TUR_FILTRE = ['fen', 'anadolu', 'sosyal', 'imam_hatip', 'meslek']

const KOVALAR = [
  { key: 'guvenli', label: 'Güvenli', icon: ShieldCheck, renk: 'from-emerald-500 to-teal-600', desc: 'Rahatça yerleşebilirsin' },
  { key: 'tutar',   label: 'Tutar',   icon: Target,      renk: 'from-amber-500 to-orange-600', desc: 'Senin seviyende — sınırda' },
  { key: 'riskli',  label: 'Riskli',  icon: Rocket,      renk: 'from-rose-500 to-fuchsia-600', desc: 'Taban üstü — denemeye değer' },
]

// Çok-yıllı arşiv değerlendirmesi rozeti (backend trend_yonu üretir)
const TREND_YONU = {
  zorlasiyor:   { label: '↗ zorlaşıyor',  cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
                  title: 'Taban yüzdeliği yıllar içinde daraldı — rekabet artıyor' },
  kolaylasiyor: { label: '↘ kolaylaşıyor', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                  title: 'Taban yüzdeliği yıllar içinde genişledi — rekabet azalıyor' },
  istikrarli:   { label: '→ istikrarlı',  cls: 'bg-white/5 text-slate-400 border-white/10',
                  title: 'Taban yüzdeliği yıllar içinde stabil' },
}

// Küçük yüzdelik trend sparkline (düşük yüzdelik = iyi = grafikte yukarı)
function YuzdelikTrend({ trend }: any) {
  const pts = (trend || []).filter((t: any) => t.yuzdelik != null).slice().reverse() // eski→yeni
  if (pts.length < 2) return null
  const W = 74, H = 22, P = 3
  const ys = pts.map((p: any) => p.yuzdelik)
  const min = Math.min(...ys), range = Math.max(Math.max(...ys) - min, 0.01)
  const points = pts.map((p: any, i: number) => ({
    x: P + (i / (pts.length - 1)) * (W - P * 2),
    // düşük yüzdelik = iyi → yukarıda (küçük y)
    y: P + ((p.yuzdelik - min) / range) * (H - P * 2),
  }))
  const path = points.map((pt: any, i: number) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`).join(' ')
  return (
    <svg width={W} height={H} className="block" aria-label={`${pts[0].yil}→${pts[pts.length - 1].yil} yüzdelik trendi`}>
      <path d={path} stroke="currentColor" strokeWidth="1.5" fill="none" className="text-accent-400" />
      {points.map((pt: any, i: number) => <circle key={i} cx={pt.x} cy={pt.y} r="1.6" className="fill-accent-300" />)}
    </svg>
  )
}

function LiseKart({ lise, inList, onToggle }: any) {
  const s = (TUR_STIL as any)[lise.tur] || TUR_STIL.diger
  return (
    <div className="rounded-xl bg-white/[0.03] border border-white/5 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-medium text-sm text-white leading-tight">{lise.okul}</div>
          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-slate-400">
            <MapPin size={10} /> {lise.ilce ? `${lise.ilce} / ` : ''}{lise.il}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${s.cls}`}>{s.label}</span>
          <button
            onClick={() => onToggle(lise)}
            title={inList ? 'Tercihten çıkar' : 'Tercih listeme ekle'}
            className={`rounded-lg px-2 py-0.5 text-[10px] border transition ${
              inList
                ? 'border-emerald-500/40 text-emerald-300 bg-emerald-500/10'
                : 'border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {inList ? '✓ Listede' : '+ Tercih'}
          </button>
        </div>
      </div>
      <div className="flex items-end justify-between mt-2">
        <div>
          <div className="text-[10px] text-slate-500">Taban yüzdelik{lise.trend?.[0]?.yil ? ` (${lise.trend[0].yil})` : ''}</div>
          <div className="text-lg font-display font-bold text-accent-300 leading-none">
            {lise.yuzdelik != null ? `%${lise.yuzdelik.toLocaleString('tr-TR')}` : '—'}
          </div>
        </div>
        <div className="text-right text-[10px] text-slate-400 space-y-0.5">
          {lise.taban_puan != null && <div>Puan: <span className="text-slate-200 font-mono">{lise.taban_puan.toFixed(2)}</span></div>}
          {lise.kontenjan != null && <div className="inline-flex items-center gap-1"><Users size={9} /> {lise.kontenjan}</div>}
        </div>
      </div>
      <div className="flex items-center justify-between mt-1.5 gap-1.5">
        <span className="text-[10px] text-slate-500 truncate">{lise.dil}</span>
        <span className="flex items-center gap-1.5 shrink-0">
          {(TREND_YONU as any)[lise.trend_yonu] && (
            <span title={(TREND_YONU as any)[lise.trend_yonu].title}
              className={`text-[9px] px-1.5 py-0.5 rounded-full border ${(TREND_YONU as any)[lise.trend_yonu].cls}`}>
              {(TREND_YONU as any)[lise.trend_yonu].label}
            </span>
          )}
          <YuzdelikTrend trend={lise.trend} />
        </span>
      </div>
    </div>
  )
}

// Robot çekirdeği — hem /lgs sayfasında hem Öneriler sekmesinde kullanılır
export function LgsRobot({ initialIl }: { initialIl?: string } = {}) {
  const [yuzdelik, setYuzdelik] = useState('')
  const [secliIller, setSecliIller] = useState<any[]>(() => (initialIl ? [initialIl] : []))  // çoklu il ('__ALL__' = Tüm Türkiye)
  const [ilce, setIlce] = useState('')
  const [ilceler, setIlceler] = useState<any[]>([])
  const [turler, setTurler] = useState<any[]>([])
  const [iller, setIller] = useState<any[]>([])
  const [pansiyon, setPansiyon] = useState('')      // '' | 'var' (yatılı) | 'yok' (gündüz)
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState<Set<string>>(new Set())
  const [tercihDocMap, setTercihDocMap] = useState<Map<string, string>>(new Map())
  const [tercihCount, setTercihCount] = useState(0)
  const [toast, setToast] = useState('')
  const [autoNot, setAutoNot] = useState('')
  const { profile, loading: profileLoading } = useUserProfile()

  useEffect(() => {
    if (initialIl) setSecliIller([initialIl])
  }, [initialIl])


  useEffect(() => {
    apiFetch('/api/v1/lgs/iller').then((d) => setIller(d.iller || [])).catch(() => {})
  }, [])

  // Profildeki LGS yüzdeliğini otomatik doldur
  useEffect(() => {
    if (profileLoading || !profile) return
    let cancelled = false
    const y = profile?.lgs?.yuzdelik
    if (cancelled || y == null) return
    setYuzdelik((prev) => {
      if (prev) return prev
      setAutoNot('Yüzdelik dilimin profilinden geldi')
      return String(y)
    })
    return () => { cancelled = true }
  }, [profile, profileLoading])

  // İlçe filtresi yalnız TEK il seçiliyken anlamlı — seçim değişince yükle/sıfırla
  const tekIl = secliIller.length === 1 && secliIller[0] !== '__ALL__' ? secliIller[0] : null
  useEffect(() => {
    setIlce('')
    if (!tekIl) { setIlceler([]); return }
    let cancelled = false
    apiFetch(`/api/v1/lgs/ilceler?il=${encodeURIComponent(tekIl)}`)
      .then((d) => { if (!cancelled) setIlceler(d.ilceler || []) })
      .catch(() => { if (!cancelled) setIlceler([]) })
    return () => { cancelled = true }
  }, [tekIl])

  function ilEkle(v: any) {
    if (!v) return
    setSecliIller((prev: any) => {
      if (v === '__ALL__') return ['__ALL__']            // Tüm Türkiye tek başına
      const temiz = prev.filter((x: any) => x !== '__ALL__')  // il seçilince ALL düşer
      return temiz.includes(v) ? temiz : [...temiz, v]
    })
  }

  function ilCikar(v: any) {
    setSecliIller((prev: any) => prev.filter((x: any) => x !== v))
  }

  // Tercih listesini canlı izle → kartlardaki "Listede/+ Tercih" senkron
  useEffect(() => {
    if (!user) {
      setTercihIds(new Set())
      setTercihDocMap(new Map())
      setTercihCount(0)
      return
    }
    // IE-046: firestore-prefs yalnız dinamik import() ile yüklenir.
    let iptal = false
    let unsub: (() => void) | undefined
    import('@/services/firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchLgsTercih(user.uid, (items) => {
        const keys = new Set<string>()
        const docMap = new Map<string, string>()
        for (const item of items) {
          const docId = String(item.id)
          const key = lgsTercihKey(item)
          keys.add(docId)
          keys.add(key)
          docMap.set(docId, docId)
          docMap.set(key, docId)
        }
        setTercihIds(keys)
        setTercihDocMap(docMap)
        setTercihCount(items.length)
      })
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user])

  function flash(msg: any) { setToast(msg); setTimeout(() => setToast(''), 2500) }

  async function toggleTercih(lise: any) {
    if (!user) { flash('Tercihe eklemek için giriş yap'); return }
    const key = lgsTercihKey(lise)
    try {
      const m = await import('@/services/firestore-prefs')
      if (tercihIds.has(key)) {
        await m.removeFromLgsTercih(user.uid, tercihDocMap.get(key) || key)
      } else {
        if (tercihCount >= MAX_LGS_TERCIH) { flash(`Liste dolu (en fazla ${MAX_LGS_TERCIH} lise)`); return }
        // order = Date.now(): size+1 silme sonrası çakışıyor; reorder 1..n normalleştirir
        await m.addToLgsTercih(user.uid, lise, Date.now())
        flash('✓ Tercih listene eklendi — Tercihlerim sayfasında')
      }
    } catch (e: any) { flash(e.message) }
  }

  function toggleTur(t: any) {
    setTurler((prev: any) => (prev.includes(t) ? prev.filter((x: any) => x !== t) : [...prev, t]))
  }

  async function bul(e: any) {
    e?.preventDefault()
    const y = parseFloat(yuzdelik)
    if (isNaN(y) || y < 0 || y > 100) {
      setError('Geçerli bir yüzdelik dilim gir (0–100 arası).')
      setTimeout(() => setError(''), 2500)
      return
    }
    // En az bir il (veya bilinçli "Tüm Türkiye") seçimi zorunlu
    if (secliIller.length === 0) {
      setError('Önce il(lerini) seç (yatılı düşünüyorsan "Tüm Türkiye").')
      setTimeout(() => setError(''), 3000)
      return
    }
    setLoading(true)
    setError('')
    try {
      const tumTurkiye = secliIller.includes('__ALL__')
      const res = await apiFetch('/api/v1/lgs/oneri', {
        method: 'POST',
        body: {
          yuzdelik: y,
          iller: tumTurkiye ? null : secliIller,
          ilce: tekIl && ilce ? ilce : null,
          turler: turler.length ? turler : null,
          pansiyon: pansiyon || null,
        },
      })
      // Aramada KULLANILAN filtreleri de sakla — özet satırı bunlardan render edilir
      // (form sonradan değişirse özet ekrandaki sonuçlarla çelişmesin).
      setData({ ...res, _iller: tumTurkiye ? [] : secliIller, _tekIl: tekIl, _ilce: (tekIl && ilce) ? ilce : null })
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-5">
        {/* Uyarı + kapsam + MEB linki */}
        <div className="card bg-amber-500/5 border-amber-500/20 text-xs text-slate-300 space-y-1.5">
          <div className="flex items-start gap-2">
            <Info size={13} className="text-amber-400 mt-0.5 shrink-0" />
            <span>
              <strong className="text-amber-300">Tahminîdir.</strong> Sonuçlar geçen yılın (son açıklanan LGS) Türkiye geneli
              taban yüzdeliklerine dayanır; bu yılki taban puanları değişebilir — garanti değildir.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Info size={13} className="text-slate-500 mt-0.5 shrink-0" />
            <span>
              Yalnızca <strong>merkezî sınavla (LGS)</strong> öğrenci alan liseleri kapsar; adrese dayalı yerleştirmeyle
              öğrenci alan okullar (öğrencilerin ~%85'i) kapsam dışıdır. Resmî tercih ve tam liste için{' '}
              <a href="https://rotamaarif.meb.gov.tr" target="_blank" rel="noopener noreferrer"
                className="text-accent-300 hover:underline inline-flex items-center gap-0.5">
                MEB Rota Maarif <ExternalLink size={10} />
              </a>.
            </span>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={bul} className="card space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs text-slate-300 mb-1 block">
                Yüzdelik dilimin <span className="text-slate-500">(ör. 2.5)</span>
              </label>
              <div className="relative">
                <input
                  type="number" min="0" max="100" step="0.01" value={yuzdelik}
                  onChange={(e) => { setYuzdelik(e.target.value); setAutoNot('') }}
                  placeholder="ör. 2.50"
                  className="input-glass w-full pr-8"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 text-sm">%</span>
              </div>
              {autoNot && <div className="text-[10px] text-accent-300 mt-1">✨ {autoNot}</div>}
            </div>
            <div>
              <label className="text-xs text-slate-300 mb-1 block">
                İl ekle <span className="text-slate-500">(birden çok seçebilirsin)</span>
              </label>
              <select value="" onChange={(e) => ilEkle(e.target.value)} className="input-glass w-full">
                <option value="" disabled>İl seçin…</option>
                <option value="__ALL__">🇹🇷 Tüm Türkiye (pansiyonlu okullar dahil)</option>
                {iller.filter((i) => !secliIller.includes(i)).map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-300 mb-1 block">
                İlçe <span className="text-slate-500">(tek il seçiliyken)</span>
              </label>
              <select value={ilce} onChange={(e) => setIlce(e.target.value)}
                disabled={!tekIl || ilceler.length === 0}
                className="input-glass w-full disabled:opacity-40">
                <option value="">Tüm ilçeler</option>
                {ilceler.map((i) => <option key={i} value={i}>{i}</option>)}
              </select>
            </div>
          </div>

          {/* Seçili iller (chip) */}
          {secliIller.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {secliIller.map((i) => (
                <span key={i}
                  className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-500/25 inline-flex items-center gap-1.5">
                  {i === '__ALL__' ? '🇹🇷 Tüm Türkiye' : i}
                  <button type="button" onClick={() => ilCikar(i)}
                    className="opacity-60 hover:opacity-100 hover:text-rose-300 transition">✕</button>
                </span>
              ))}
            </div>
          )}

          {/* Yatılı/gündüz (pansiyon) filtresi */}
          <div>
            <label className="text-xs text-slate-300 mb-1 block">Pansiyon (yatılı)</label>
            <div className="flex gap-1.5">
              {[['', 'Farketmez'], ['var', '🛏 Yatılı (pansiyonlu)'], ['yok', '🏠 Gündüz (pansiyonsuz)']].map(([v, l]) => (
                <button key={v || 'hepsi'} type="button" onClick={() => setPansiyon(v)}
                  className={`text-xs px-2.5 py-1.5 rounded-lg border transition ${
                    pansiyon === v
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-200 font-medium'
                      : 'border-white/10 text-slate-400 hover:bg-white/5'
                  }`}>
                  {l}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-300 mb-1 block">Lise türü <span className="text-slate-500">(boş = hepsi)</span></label>
            <div className="flex flex-wrap gap-1.5">
              {TUR_FILTRE.map((t: any) => {
                const aktif = turler.includes(t)
                return (
                  <button key={t} type="button" onClick={() => toggleTur(t)}
                    className={`text-xs px-2.5 py-1 rounded-lg border transition ${
                      aktif ? `${(TUR_STIL as any)[t].cls} font-medium` : 'border-white/10 text-slate-400 hover:bg-white/5'
                    }`}>
                    {(TUR_STIL as any)[t].label}
                  </button>
                )
              })}
            </div>
          </div>
          <button type="submit" disabled={loading}
            className="btn-primary w-full inline-flex items-center justify-center gap-2 disabled:opacity-50">
            {loading ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
            Liseleri Bul
          </button>
          {error && <div className="text-xs text-rose-300 text-center">⚠️ {error}</div>}
        </form>

        {toast && (
          <div className="text-xs text-center text-accent-200 bg-accent-500/10 border border-accent-500/30 rounded-lg py-2">
            {toast}
          </div>
        )}

        {/* Sonuçlar */}
        <AnimatePresence>
          {data && (
            <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              <div className="text-center text-xs text-slate-400">
                <strong className="text-white">%{data.yuzdelik}</strong> yüzdelik dilimiyle
                {data._iller && data._iller.length
                  ? <> <strong className="text-white">{data._tekIl && data._ilce ? `${data._tekIl} / ${data._ilce}` : data._iller.join(', ')}</strong>'da</>
                  : ' Türkiye genelinde'}{' '}
                <span className="text-emerald-300">{data.sayilar.guvenli}</span> güvenli ·{' '}
                <span className="text-amber-300">{data.sayilar.tutar}</span> tutar ·{' '}
                <span className="text-rose-300">{data.sayilar.riskli}</span> riskli lise
              </div>

              {data.sayilar.guvenli + data.sayilar.tutar + data.sayilar.riskli === 0 && (
                <div className="card text-center text-sm text-slate-400">
                  Bu filtreyle lise bulunamadı. İl/tür filtresini genişletmeyi dene.
                </div>
              )}

              {KOVALAR.map((kova) => {
                const items = data[kova.key] || []
                if (items.length === 0) return null
                return (
                  <div key={kova.key} className="card">
                    <div className="flex items-center gap-2 mb-3">
                      <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${kova.renk} flex items-center justify-center`}>
                        <kova.icon size={16} className="text-white" />
                      </div>
                      <div>
                        <h2 className="font-display font-semibold text-white leading-none">
                          {kova.label} <span className="text-xs text-slate-400 font-normal">({data.sayilar[kova.key]})</span>
                        </h2>
                        <p className="text-[10px] text-slate-500">{kova.desc}</p>
                      </div>
                    </div>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {items.map((l: any, i: number) => (
                        <LiseKart key={`${l.okul}-${i}`} lise={l}
                          inList={tercihIds.has(lgsTercihKey(l))} onToggle={toggleTercih} />
                      ))}
                    </div>
                    {data.sayilar[kova.key] > items.length && (
                      <div className="text-[10px] text-slate-500 text-center mt-2">
                        + {data.sayilar[kova.key] - items.length} lise daha (il/tür filtresiyle daralt)
                      </div>
                    )}
                  </div>
                )
              })}

              <div className="text-[10px] text-slate-600 text-center flex items-center justify-center gap-1.5">
                <Info size={11} /> {data.not}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
    </div>
  )
}

export default function LGS() {
  const { ilSlug } = useParams<{ ilSlug?: string }>()
  const [sehirler, setSehirler] = useState<any[]>([])
  const [ilData, setIlData] = useState<any>(null)
  const [ilLoading, setIlLoading] = useState(false)
  const [ilError, setIlError] = useState('')
  const [ilNotFound, setIlNotFound] = useState(false)
  const [ilceFiltre, setIlceFiltre] = useState('')
  const [turFiltre, setTurFiltre] = useState('ALL')
  const { user } = useAuth()
  const [tercihIds, setTercihIds] = useState<Set<string>>(new Set())
  const [tercihDocMap, setTercihDocMap] = useState<Map<string, string>>(new Map())
  const [tercihCount, setTercihCount] = useState(0)
  const [cityToast, setCityToast] = useState('')

  useEffect(() => {
    apiFetch('/api/v1/lgs/sehirler').then((d) => setSehirler(d?.items || [])).catch(() => {})
  }, [])

  useEffect(() => {
    if (!ilSlug) {
      setIlData(null)
      setIlError('')
      setIlNotFound(false)
      return
    }
    let cancelled = false
    setIlLoading(true)
    setIlError('')
    setIlNotFound(false)
    setIlceFiltre('')
    setTurFiltre('ALL')
    apiFetch(`/api/v1/lgs/il/${encodeURIComponent(ilSlug)}`)
      .then((d) => { if (!cancelled) setIlData(d) })
      .catch((e) => {
        if (cancelled) return
        // Kodsuz 404 = API dışı/proxy 404'ü — "kayıt yok" sayma, noindex yok.
        const yok = e?.status === 404 && e?.code === 'not_found'
        setIlNotFound(yok)
        setIlError(yok ? 'Bu il için LGS lise verisi bulunamadı.' : (e?.message || 'Veri alınamadı'))
      })
      .finally(() => { if (!cancelled) setIlLoading(false) })
    return () => { cancelled = true }
  }, [ilSlug])

  useEffect(() => {
    if (!ilSlug || !user) {
      setTercihIds(new Set())
      setTercihDocMap(new Map())
      setTercihCount(0)
      return
    }
    // IE-046: firestore-prefs yalnız dinamik import() ile yüklenir.
    let iptal = false
    let unsub: (() => void) | undefined
    import('@/services/firestore-prefs').then((m) => {
      if (iptal) return
      unsub = m.watchLgsTercih(user.uid, (items) => {
        const keys = new Set<string>()
        const docMap = new Map<string, string>()
        for (const item of items) {
          const docId = String(item.id)
          const key = lgsTercihKey(item)
          keys.add(docId)
          keys.add(key)
          docMap.set(docId, docId)
          docMap.set(key, docId)
        }
        setTercihIds(keys)
        setTercihDocMap(docMap)
        setTercihCount(items.length)
      })
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [ilSlug, user])

  async function toggleCityTercih(lise: any) {
    if (!user) { setCityToast('Tercihe eklemek için giriş yap'); setTimeout(() => setCityToast(''), 2400); return }
    const key = lgsTercihKey(lise)
    try {
      const m = await import('@/services/firestore-prefs')
      if (tercihIds.has(key)) {
        await m.removeFromLgsTercih(user.uid, tercihDocMap.get(key) || key)
      } else {
        if (tercihCount >= MAX_LGS_TERCIH) { setCityToast(`Liste dolu (en fazla ${MAX_LGS_TERCIH} lise)`); setTimeout(() => setCityToast(''), 2400); return }
        await m.addToLgsTercih(user.uid, lise, Date.now())
        setCityToast('✓ Tercih listene eklendi')
        setTimeout(() => setCityToast(''), 2400)
      }
    } catch (e: any) { setCityToast(e?.message || 'İşlem başarısız'); setTimeout(() => setCityToast(''), 2400) }
  }

  const filteredLiseler = useMemo(() => {
    const list = ilData?.liseler || []
    return list.filter((l: any) => {
      if (ilceFiltre && l.ilce !== ilceFiltre) return false
      if (turFiltre !== 'ALL' && l.tur !== turFiltre) return false
      return true
    })
  }, [ilData, ilceFiltre, turFiltre])

  // Veri gelmeden geçici ad: slug yerine TR_ILLER'den Türkçe karakterli ad ("adiyaman" → "Adıyaman").
  const ilName = ilData?.il || (ilSlug ? ilAdiFromSlug(ilSlug) : '')
  const displayIl = trTitleCase(ilName)

  return (
    <>
      <BackgroundScene />
      {ilSlug ? (
        <Seo
          title={lgsCityTitle(trTitleCase(ilName, { shortKibris: true }), TERCIH_YILI)}
          description={clampDesc(`${displayIl} ilindeki Fen, Anadolu, Sosyal Bilimler ve İmam Hatip liselerinin LGS taban puanları, yüzdelik dilimleri ve ilçelere göre lise listesi.`)}
          path={`/lgs/${ilSlug}`}
          noindex={ilNotFound}
        />
      ) : (
        <Seo
          title={`LGS Tercih Robotu ${TERCIH_YILI} — Lise Taban Puanları & Yüzdelik`}
          description="LGS yüzdelik dilimini gir; 81 il ve ilçedeki Fen, Anadolu, Sosyal Bilimler ve İmam Hatip liselerinin taban puanlarını ve yüzdelik dilimlerini listele."
          path="/lgs"
        />
      )}

      {cityToast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl glass text-xs text-white pointer-events-none">
          {cityToast}
        </div>
      )}

      <div className="space-y-6">
        {ilSlug && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/lgs" className="btn-ghost text-xs inline-flex items-center gap-1.5">
              <ArrowLeft size={13} /> Tüm Türkiye LGS Robotu
            </Link>
            <Link to={`/universiteler/${ilSlug}`} className="btn-ghost text-xs inline-flex items-center gap-1.5">
              {displayIl} Üniversiteleri <ArrowRight size={13} />
            </Link>
          </div>
        )}

        <div className="text-center">
          <div className="w-14 h-14 mx-auto mb-2 rounded-2xl bg-gradient-to-br from-green-500 to-emerald-600 flex items-center justify-center shadow-lg">
            <School size={28} className="text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-display font-bold text-white">
            {ilSlug ? (
              <>{displayIl} <span className="gradient-text">Lise Taban Puanları ve Yüzdelik Dilimleri</span></>
            ) : (
              <>LGS <span className="gradient-text">Tercih Robotu</span></>
            )}
          </h1>
          <p className="text-sm text-slate-400 max-w-xl mx-auto mt-1">
            {ilSlug
              ? `${displayIl} genelindeki merkezi sınavla öğrenci alan liseler ve geçmiş yıl MEB taban yüzdelik dilimleri (${ilData?.yil || TERCIH_YILI} referans verisi).`
              : <>Yüzdelik dilimini gir → geçen yılın taban puanlarına göre <strong className="text-emerald-300">girebileceğin liseleri</strong> güvenli / tutar / riskli olarak gör.</>}
          </p>
        </div>

        {ilSlug && ilLoading ? (
          <div className="text-center py-8"><Loader2 className="animate-spin mx-auto text-accent-400" /></div>
        ) : ilSlug && ilError ? (
          <div className="card text-center space-y-3 py-8">
            <p className="text-slate-300">{ilError}</p>
            <Link to="/lgs" className="btn-primary text-xs inline-flex items-center gap-1">LGS Robotuna Dön</Link>
          </div>
        ) : ilSlug && ilData && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="card !p-3 text-center">
                <div className="text-[11px] text-slate-400">Sınavlı Lise</div>
                <div className="text-xl font-bold text-white">{ilData.toplam_lise}</div>
              </div>
              <div className="card !p-3 text-center">
                <div className="text-[11px] text-slate-400">İlçe</div>
                <div className="text-xl font-bold text-slate-200">{ilData.ilce_sayisi}</div>
              </div>
              <div className="card !p-3 text-center">
                <div className="text-[11px] text-slate-400">En İyi Yüzdelik</div>
                <div className="text-xl font-bold text-accent-300">
                  {ilData.en_iyi_yuzdelik != null ? `%${Number(ilData.en_iyi_yuzdelik).toLocaleString('tr-TR')}` : '—'}
                </div>
              </div>
              <div className="card !p-3 text-center">
                <div className="text-[11px] text-slate-400">Fen / Anadolu</div>
                <div className="text-xl font-bold text-emerald-300">
                  {ilData.tur_dagilimi?.fen || 0} / {ilData.tur_dagilimi?.anadolu || 0}
                </div>
              </div>
            </div>

            <div className="card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display font-semibold text-white text-base">
                  {displayIl} Sınavla Öğrenci Alan Liseler ({filteredLiseler.length})
                </h2>
                <div className="flex flex-wrap gap-2">
                  <select
                    aria-label="İlçe seç"
                    value={ilceFiltre}
                    onChange={(e) => setIlceFiltre(e.target.value)}
                    className="input-glass !py-1.5 text-xs !w-auto"
                  >
                    <option value="">Tüm İlçeler</option>
                    {(ilData.ilceler || []).map((ic: string) => (
                      <option key={ic} value={ic}>{trTitleCase(ic)}</option>
                    ))}
                  </select>
                  <select
                    aria-label="Okul türü seç"
                    value={turFiltre}
                    onChange={(e) => setTurFiltre(e.target.value)}
                    className="input-glass !py-1.5 text-xs !w-auto"
                  >
                    <option value="ALL">Tüm Türler</option>
                    {TUR_FILTRE.map((t) => (
                      <option key={t} value={t}>{(TUR_STIL as any)[t]?.label || t}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                {filteredLiseler.map((l: any, i: number) => (
                  <LiseKart
                    key={`${l.okul}-${i}`}
                    lise={l}
                    inList={tercihIds.has(lgsTercihKey(l))}
                    onToggle={toggleCityTercih}
                  />
                ))}
              </div>
              {filteredLiseler.length === 0 && (
                <div className="text-center text-sm text-slate-500 py-4">Bu filtreyle eşleşen lise bulunamadı.</div>
              )}
            </div>
          </>
        )}

        <LgsRobot initialIl={ilData?.il} />

        {sehirler.length > 0 && (
          <div className="card space-y-3">
            <h2 className="font-display font-semibold text-white text-base flex items-center gap-2">
              <MapPin size={16} className="text-emerald-300" /> 81 İlde LGS Lise Taban Puanları
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
              {sehirler.map((s: any) => (
                <Link
                  key={s.slug}
                  to={`/lgs/${s.slug}`}
                  className={`px-2.5 py-2 rounded-lg text-xs border transition truncate flex items-center justify-between gap-1 ${
                    ilSlug === s.slug
                      ? 'bg-accent-500/20 border-accent-500/40 text-white font-semibold'
                      : 'bg-white/[0.02] border-white/10 text-slate-300 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="truncate">{trTitleCase(s.il)}</span>
                  <span className="text-[10px] text-slate-500 shrink-0">{s.toplam_lise}</span>
                </Link>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  )
}
