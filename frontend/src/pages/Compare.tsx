import { useState, useEffect, useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  BarChart3, Loader2, AlertCircle, ArrowLeft, TrendingUp,
  Award, Calendar, Users, Building2,
  MapPin, GraduationCap, ExternalLink, X, Sparkles,
} from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import MiniTrend from '../components/MiniTrend'
import { useAuth } from '../contexts/AuthContext'
import { apiFetch } from '../lib/api'
import { buildUnifiedUserContext } from '../lib/aiUserContext'
import { safeHref } from '../lib/safeUrl'
import { api } from '@/services/api'


function numberOrDash(v: any, fmt = (x: any) => x) {
  if (v === null || v === undefined) return '—'
  try { return fmt(v) } catch { return '—' }
}

function fmtRank(v: any) {
  return v == null ? '—' : v.toLocaleString('tr-TR')
}

function fmtScore(v: any) {
  return v == null ? '—' : Number(v).toFixed(2)
}

function fmtFee(it: any) {
  const v = it?.fee_try
  if (v) return v.toLocaleString('tr-TR') + ' ₺/yıl'
  // Ücret boş: yalnız DEVLET üniversitesiyse ücretsiz; vakıf/özelde veri yok demektir
  const t = (it?.university_type || '').toLowerCase()
  return t.includes('devlet') ? 'Devlet (ücretsiz)' : '—'
}


/** Mini SVG line chart for trend (year → rank). Y axis ters (küçük = yukarı). */
function DiffMark({ field, code, diffs }: any) {
  const d = diffs?.[field]
  if (!d) return null
  if (d.best_code === code) {
    return <span className="ml-1 inline-block px-1 rounded text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">EN İYİ</span>
  }
  if (d.worst_code === code) {
    return <span className="ml-1 inline-block px-1 rounded text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/30">EN ZAYIF</span>
  }
  return null
}


function Row({ label, items, fmt, diffField, diffs, Icon }: { label: string; items: any[]; fmt: (it: any) => any; diffField?: string; diffs?: any; Icon?: any }) {
  return (
    <div className="grid grid-cols-[120px_repeat(auto-fit,minmax(0,1fr))] gap-2 py-2 border-b border-white/5 last:border-b-0">
      <div className="text-xs text-slate-400 flex items-center gap-1.5">
        {Icon && <Icon size={11} className="text-slate-500" />}
        {label}
      </div>
      {items.map((it, i) => {
        const value = it.found ? fmt(it) : '—'
        return (
          <div key={i} className="text-sm text-slate-200 font-medium">
            {value}
            {diffField && it.found && <DiffMark field={diffField} code={it.code} diffs={diffs} />}
          </div>
        )
      })}
    </div>
  )
}


function ProgramHeader({ item, onRemove }: any) {
  if (!item.found) {
    return (
      <div className="card border-rose-500/30 bg-rose-500/5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-rose-300">
            <AlertCircle size={16} />
            <span className="text-sm">Kod bulunamadı: <strong>{item.code}</strong></span>
          </div>
          <button onClick={onRemove} className="text-slate-400 hover:text-rose-300">
            <X size={14} />
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="card relative overflow-hidden">
      <button
        onClick={onRemove}
        className="absolute top-3 right-3 text-slate-500 hover:text-rose-400 transition"
        title="Listeden çıkar"
      >
        <X size={14} />
      </button>
      <div className="flex items-start gap-3">
        {item.logo_url ? (
          <img
            src={item.logo_url}
            alt=""
            className="w-12 h-12 rounded-lg object-cover shrink-0 bg-white/5 p-1"
            onError={(e) => { e.currentTarget.style.display = 'none' }}
          />
        ) : (
          <div className="w-12 h-12 rounded-lg bg-gradient-to-br from-brand-500/30 to-accent-500/30 border border-white/10 flex items-center justify-center shrink-0">
            <GraduationCap size={20} className="text-accent-300" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <div className="text-[10px] text-slate-500 font-mono mb-0.5">{item.code}</div>
          <div className="font-display font-semibold text-white text-sm truncate" title={item.department_name}>
            {item.department_name}
          </div>
          <div className="text-xs text-slate-400 mt-1 truncate" title={item.university_name}>
            {item.university_name}
          </div>
          <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
            <MapPin size={10} />
            <span>{item.city}</span>
            {item.university_type && (
              <>
                <span className="text-slate-700">•</span>
                <span>{item.university_type}</span>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}


export default function Compare() {
  const { user } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const codesFromUrl = useMemo(
    () => (searchParams.get('d') || '').split(',').map((c) => c.trim()).filter(Boolean),
    [searchParams],
  )

  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [aiSummary, setAiSummary] = useState('')
  const [aiLoading, setAiLoading] = useState(false)

  useEffect(() => {
    if (codesFromUrl.length < 2) {
      setData(null)
      setError(null)
      setLoading(false)
      setAiLoading(false)
      setAiSummary('')
      return
    }

    let cancelled = false
    setLoading(true)
    setError(null)

    apiFetch('/api/v1/programs/compare', {
      method: 'POST',
      body: { codes: codesFromUrl.slice(0, 5) },
    })
      .then((d) => {
        if (cancelled) return
        if (d.error) {
          setError(d.error)
          setData(null)
        } else {
          setData(d)
        }
      })
      .catch((e) => {
        if (cancelled) return
        setError(e.message || 'Bilinmeyen hata')
        setData(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => { cancelled = true }
  }, [codesFromUrl])

  // AI comparison summary
  useEffect(() => {
    if (!data || !data.items || data.items.filter((it: any) => it.found).length < 2) {
      setAiSummary('')
      setAiLoading(false)
      return
    }
    const found = data.items.filter((it: any) => it.found)
    const names = found.map((it: any) => `${it.department_name} (${it.university_name})`).join(', ')
    const summary = found.map((it: any) => {
      const parts = [it.department_name]
      if (it.base_rank != null) parts.push(`sıra: ${it.base_rank.toLocaleString('tr-TR')}`)
      if (it.base_score != null) parts.push(`puan: ${it.base_score.toFixed(2)}`)
      if (it.university_type) parts.push(it.university_type)
      if (it.city) parts.push(it.city)
      return parts.join(' · ')
    }).join('\\n')
    const q = `Şu programları karşılaştır: ${names}. Veriler:\\n${summary}\\n\\nBu programlar arasında en iyi seçim hangisi ve neden? Kısa (3-4 cümle) Türkçe tavsiye ver.`
    if (q.length > 490) {
      setAiLoading(false)
      return
    }

    let cancelled = false
    setAiLoading(true)
    buildUnifiedUserContext(user, 'YKS')
      .catch(() => null)
      .then((uc) =>
        apiFetch('/api/v1/ask', {
          method: 'POST',
          body: { query: q, ...(uc ? { user_context: uc } : {}) },
        })
      )
      .then((r) => { if (!cancelled) setAiSummary(r?.text || '') })
      .catch(() => { if (!cancelled) setAiSummary('') })
      .finally(() => { if (!cancelled) setAiLoading(false) })
    return () => { cancelled = true }
  }, [data, user])

  function removeCode(code: any) {
    const remaining = codesFromUrl.filter((c) => c !== code)
    setSearchParams({ d: remaining.join(',') })
  }

  const items = data?.items || []
  const diffs = data?.diffs || {}
  const found = items.filter((it: any) => it.found)

  // Burs/Ücret ve İstihdam bilgilerini yükle
  const [scholarshipData, setScholarshipData] = useState<any>({})
  const [employmentData, setEmploymentData] = useState<any>({})

  useEffect(() => {
    if (found.length === 0) {
      setScholarshipData({})
      setEmploymentData({})
      return
    }
    let cancelled = false
    const codeSet = new Set(found.map((it: any) => String(it.code)))
    // Burs bilgisi (kod başına 404 üreten çağrılar yerine tek liste isteği)
    api.scholarshipList().catch(() => null).then((res) => {
      if (cancelled) return
      const map: any = {}
      for (const item of (res?.items || [])) {
        const pc = String(item?.program_code || '')
        if (pc && codeSet.has(pc)) map[pc] = item
      }
      setScholarshipData(map)
    })
    // İstihdam bilgisi
    api.employmentList().catch(() => null).then((res) => {
      if (cancelled) return
      const map: any = {}
      for (const item of (res?.items || [])) {
        const pc = String(item?.program_code || '')
        if (pc && codeSet.has(pc)) map[pc] = item
      }
      setEmploymentData(map)
    })
    return () => { cancelled = true }
  }, [data])

  return (
    <>
      <BackgroundScene />

      <div className="space-y-6">
        {/* Header */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
          className="flex items-center justify-between flex-wrap gap-3"
        >
          <div>
            <h1 className="font-display font-bold text-2xl text-white flex items-center gap-2">
              <BarChart3 size={22} className="text-accent-400" />
              Bölüm Karşılaştırma
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              2 ila 5 program kodunu yan yana karşılaştır (taban, sıra, trend, akademik kadro)
            </p>
          </div>
          <Link to="/tercih" className="btn-ghost inline-flex items-center gap-2 text-sm">
            <ArrowLeft size={14} /> Tercih Listem
          </Link>
        </motion.div>

        {/* Boş durum */}
        {codesFromUrl.length < 2 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="card text-center py-12"
          >
            <BarChart3 size={48} className="mx-auto text-slate-600 mb-3" />
            <h2 className="font-display font-semibold text-lg text-white mb-2">
              Henüz karşılaştırma yapılmadı
            </h2>
            <p className="text-sm text-slate-400 mb-4">
              Tercih Listenden 2-5 program seç, "Karşılaştır" butonuna bas.
            </p>
            <Link to="/tercih" className="btn-primary inline-flex items-center gap-2 text-sm">
              Tercih Listene Git
            </Link>
          </motion.div>
        )}

        {loading && (
          <div className="card text-center py-12">
            <Loader2 size={32} className="mx-auto animate-spin text-accent-400 mb-3" />
            <p className="text-sm text-slate-400">Veriler getiriliyor…</p>
          </div>
        )}

        {error && !loading && (
          <div className="card border-rose-500/30 bg-rose-500/5 text-rose-200 text-sm flex items-start gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <div>{error}</div>
          </div>
        )}

        {data && !loading && (
          <>
            {/* Program başlıkları + Karşılaştırma tablosu — mobilde yatay kaydırmalı */}
            <div className="overflow-x-auto pb-2 -mx-1 px-1">
              <div
                className="space-y-4"
                style={{ minWidth: items.length >= 2 ? `${Math.max(460, items.length * 175)}px` : undefined }}
              >
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4 }}
                  className="grid gap-3"
                  style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
                >
                  {items.map((it: any) => (
                    <ProgramHeader key={it.code} item={it} onRemove={() => removeCode(it.code)} />
                  ))}
                </motion.div>

                {/* Karşılaştırma tablosu */}
                {found.length >= 2 && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.5, delay: 0.1 }}
                    className="card"
                  >
                    <h2 className="font-display font-semibold text-white text-lg mb-4 flex items-center gap-2">
                      <Award size={16} className="text-amber-400" />
                      Sayısal Karşılaştırma
                    </h2>

                    <Row label="Başarı sırası"   items={items} fmt={(it) => fmtRank(it.base_rank)}   diffField="base_rank"   diffs={diffs} Icon={TrendingUp} />
                    <Row label="Taban puan"       items={items} fmt={(it) => fmtScore(it.base_score)} diffField="base_score"  diffs={diffs} Icon={Award} />
                    <Row label="Puan türü"        items={items} fmt={(it) => it.score_type || '—'} />
                    <Row label="Kontenjan"        items={items} fmt={(it) => numberOrDash(it.quota)} diffField="quota" diffs={diffs} />
                    <Row label="Yerleşen"          items={items} fmt={(it) => numberOrDash(it.yerlesen)} diffField="yerlesen" diffs={diffs} />
                    <Row label="Süre"              items={items} fmt={(it) => it.duration_years ? `${it.duration_years} yıl` : '—'} />
                    <Row label="Eğitim dili"       items={items} fmt={(it) => it.education_language || '—'} />
                    <Row label="Burs"               items={items} fmt={(it) => it.scholarship || '—'} />
                    <Row label="Ücret"              items={items} fmt={(it) => fmtFee(it)} diffField="fee_try" diffs={diffs} />
                    {(Object.keys(scholarshipData).length > 0 || Object.keys(employmentData).length > 0) && (
                      <div className="my-2 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-200/90">
                        ⓘ Burs oranı ve istihdam/maaş satırları örnek/temsilî sektör verisidir; kesin bilgi için ÖSYM kılavuzunu ve üniversitenin resmî sayfasını kontrol edin.
                      </div>
                    )}
                    {Object.keys(scholarshipData).length > 0 && (
                      <>
                        <Row label="Burs oranı"     items={items} fmt={(it) => {
                          const s = scholarshipData[it.code]
                          return s ? (s.scholarship_rate != null ? `%${s.scholarship_rate}` : '—') : '—'
                        }} />
                        <Row label="Burs türü"      items={items} fmt={(it) => {
                          const s = scholarshipData[it.code]
                          return s?.scholarship_type || '—'
                        }} />
                      </>
                    )}
                    {Object.keys(employmentData).length > 0 && (
                      <>
                        <Row label="İş bulma oranı" items={items} fmt={(it) => {
                          const e = employmentData[it.code]
                          return e?.employment_rate != null ? `%${e.employment_rate}` : '—'
                        }} diffField="employment_rate" diffs={diffs} />
                        <Row label="Ort. maaş"      items={items} fmt={(it) => {
                          const e = employmentData[it.code]
                          return e?.avg_salary_try != null ? `${e.avg_salary_try.toLocaleString('tr-TR')} ₺` : '—'
                        }} />
                        <Row label="İstihdam sektörü" items={items} fmt={(it) => {
                          const e = employmentData[it.code]
                          return e?.employment_sector || '—'
                        }} />
                      </>
                    )}
                    <Row label="Akreditasyon"      items={items} fmt={(it) => it.accreditation || '—'} />
                    <Row label="Min başarı sırası" items={items} fmt={(it) => it.min_basari_sirasi_kosul || '—'} />
                    {/* DGS (dikey geçiş) — kod eşleşen programlarda; DGS'li kullanıcı
                        da aynı sekmeden karşılaştırabilsin */}
                    {items.some((it: any) => it.dgs_min_puan != null) && (<>
                      <Row label="DGS taban puanı" items={items}
                        fmt={(it) => it.dgs_min_puan != null
                          ? `${it.dgs_min_puan.toFixed(2)} (${it.dgs_puan_turu || '?'})` : '—'} />
                      <Row label="DGS kontenjan" items={items}
                        fmt={(it) => numberOrDash(it.dgs_kontenjan)} />
                    </>)}

                    <div className="h-3" />

                    <h3 className="font-display font-semibold text-white text-sm mb-3 flex items-center gap-2 mt-2 border-t border-white/5 pt-4">
                      <Building2 size={14} className="text-cyber-cyan" />
                      Üniversite Bilgileri
                </h3>
                <Row label="Türü"         items={items} fmt={(it) => it.university_type || '—'} />
                <Row label="Kuruluş yılı" items={items} fmt={(it) => numberOrDash(it.founded_year)} diffField="founded_year" diffs={diffs} Icon={Calendar} />
                <Row label="Bölge"         items={items} fmt={(it) => it.region || '—'} />
                <Row
                  label="Web sitesi"
                  items={items}
                  fmt={(it) => safeHref(it.website) ? (
                    <a href={safeHref(it.website)} target="_blank" rel="noopener noreferrer" className="text-accent-300 hover:text-accent-200 inline-flex items-center gap-1">
                      Aç <ExternalLink size={10} />
                    </a>
                  ) : '—'}
                />

                <div className="h-3" />

                <h3 className="font-display font-semibold text-white text-sm mb-3 flex items-center gap-2 mt-2 border-t border-white/5 pt-4">
                  <Users size={14} className="text-emerald-400" />
                  Akademik Kadro
                </h3>
                <Row label="Toplam"     items={items} fmt={(it) => numberOrDash(it.academic_total)} diffField="academic_total" diffs={diffs} />
                <Row label="Profesör"   items={items} fmt={(it) => numberOrDash(it.academic_professor)} />
                <Row label="Doçent"     items={items} fmt={(it) => numberOrDash(it.academic_associate)} />
                <Row label="Dr. Öğr."   items={items} fmt={(it) => numberOrDash(it.academic_assistant)} />

                <div className="h-3" />

                <h3 className="font-display font-semibold text-white text-sm mb-3 flex items-center gap-2 mt-2 border-t border-white/5 pt-4">
                  <TrendingUp size={14} className="text-accent-400" />
                  Sıralama Trendi
                </h3>
                <div
                  className="grid gap-2 pt-2"
                  style={{ gridTemplateColumns: `120px repeat(${items.length}, minmax(0, 1fr))` }}
                >
                    <div className="text-xs text-slate-400">3 yıllık trend</div>
                  {items.map((it: any) => (
                    <div key={it.code} className="text-accent-300">
                      <MiniTrend trend={it.trend} />
                    </div>
                  ))}
                </div>
              </motion.div>
            )}
              </div>
            </div>

            {/* AI Karşılaştırma Özeti */}
            {found.length >= 2 && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: 0.3 }}
                className="card border-accent-500/30 bg-accent-500/5 mt-4"
              >
                <div className="flex items-center gap-2 mb-2">
                  <Sparkles size={16} className="text-accent-300" />
                  <h3 className="font-display font-semibold text-white text-sm">AI Karşılaştırma Özeti</h3>
                </div>
                {aiLoading ? (
                  <div className="flex items-center gap-2 text-sm text-slate-400">
                    <Loader2 size={14} className="animate-spin" /> Analiz ediliyor…
                  </div>
                ) : aiSummary ? (
                  <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">{aiSummary}</p>
                ) : (
                  <p className="text-xs text-slate-500">Karşılaştırma özeti yükleniyor…</p>
                )}
              </motion.div>
            )}

            {/* Legend */}
            {found.length >= 2 && Object.keys(diffs).length > 0 && (
              <div className="text-xs text-slate-500 flex items-center gap-3 flex-wrap">
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block px-1 rounded text-[9px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">EN İYİ</span>
                  Her kategoride en güçlü program
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block px-1 rounded text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/30">EN ZAYIF</span>
                  En geride olan
                </span>
              </div>
            )}
          </>
        )}

        <div className="card !p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-300">
            Program kodu yerine iki genel bölümü (ör. Bilgisayar mı Yazılım mı, Tıp mı Diş Hekimliği mi) kıyaslamak ister misin?
          </div>
          <Link to="/bolum-karsilastir" className="btn-ghost text-xs shrink-0">
            Bölüm vs Bölüm Rehberi →
          </Link>
        </div>
      </div>
    </>
  )
}
