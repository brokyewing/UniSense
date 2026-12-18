import { useState, useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  Building2, MapPin, Search, ArrowLeft, ExternalLink, GraduationCap,
  Landmark, Loader2, ArrowRight, Info,
} from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import Seo from '../components/Seo'
import { apiFetch } from '../lib/api'
import AdInline from '../components/AdInline'
import { useAdContent } from '../lib/adContent'
import { safeHref } from '../lib/safeUrl'
import { TERCIH_YILI } from '../lib/donem'
import { trTitleCase, trIcerir } from '../lib/trFormat'
import { cityUniTitle, clampDesc, ilAdiFromSlug } from '../lib/seoTitle'
import { jsonOku } from '../lib/prerenderData'

// İçerik içi reklam yuvası konumları (öğe sayısına göre).
const AD_AFTER_UNI = 11
const AD_AFTER_CITY = 14

export default function Universiteler() {
  const { ilSlug } = useParams<{ ilSlug?: string }>()
  // Prerender'ın gömdüğü il verisi (yalnız bu ilin sayfasında geçerli): spinner'sız başlangıç durumu.
  const embedded = useMemo(() => {
    if (!ilSlug) return null
    const d = jsonOku('prerender-uni')
    return d && d.slug === ilSlug ? d : null
  }, [ilSlug])
  const [citiesData, setCitiesData] = useState<any>(null)
  const [detay, setCityDetail] = useState<any>(() => embedded)
  const [yukleniyorState, setLoading] = useState(() => !embedded)
  // Hata/404 hangi ile ait: il değişiminde (SPA: istanbul → ankara) eski ilin durumu bir kare bile görünmesin.
  const [hata, setHata] = useState<{ il?: string; error: string; notFound: boolean }>({ il: ilSlug, error: '', notFound: false })
  // Verinin hangi ilSlug için yüklendiği (hub = undefined); eski ilin verisi reklam sinyali açmasın.
  const [loadedIl, setLoadedIl] = useState<string | undefined>(() => (embedded ? ilSlug : undefined))
  const [q, setQ] = useState('')
  const [tur, setTur] = useState<'ALL' | 'DEVLET' | 'VAKIF'>('ALL')

  // Türetilmiş durum (render anında, effect beklemeden): veri/hata/404/loading YALNIZ kendi iline ait.
  // İl değişince (`istanbul → ankara`) eski ilin içeriği/başlığı bir kare bile çizilmez.
  const cityDetail = ilSlug && detay && detay.slug && detay.slug !== ilSlug ? null : detay
  const error = hata.il === ilSlug ? hata.error : ''
  const notFound = hata.il === ilSlug ? hata.notFound : false
  const loading = ilSlug
    ? yukleniyorState || (!cityDetail && !error && !notFound)
    : yukleniyorState || detay != null // hub: önceki ilin detayı temizlenene dek bekle

  useEffect(() => {
    let cancelled = false
    setHata({ il: ilSlug, error: '', notFound: false })
    if (ilSlug) {
      // Gömülü veri varsa içerik hemen görünür; ağ yalnızca arkada tazeler (ağ hatası içeriği bozmaz).
      if (embedded) {
        setCityDetail(embedded)
        setLoadedIl(ilSlug)
        setLoading(false)
      } else {
        setLoading(true)
      }
      apiFetch(`/api/v1/universiteler/${encodeURIComponent(ilSlug)}`)
        .then((d) => {
          if (cancelled) return
          // İçerik değişmediyse aynı nesneyi koru: yeniden çizim ve kayma olmasın.
          setCityDetail((prev: any) => (prev && JSON.stringify(prev) === JSON.stringify(d) ? prev : d))
          setLoadedIl(ilSlug)
        })
        .catch((e) => {
          if (cancelled || embedded) return
          // Kodsuz 404 = API dışı/proxy 404'ü — "kayıt yok" sayma, noindex yok.
          const yok = e?.status === 404 && e?.code === 'not_found'
          setHata({
            il: ilSlug,
            error: yok ? 'Bu şehir için üniversite kaydı bulunamadı.' : (e?.message || 'Veri alınamadı'),
            notFound: yok,
          })
        })
        .finally(() => { if (!cancelled) setLoading(false) })
    } else {
      setLoading(true)
      setCityDetail(null)
      apiFetch('/api/v1/universiteler')
        .then((d) => { if (!cancelled) { setCitiesData(d); setLoadedIl(undefined) } })
        .catch((e) => { if (!cancelled) setHata({ il: undefined, error: e?.message || 'Veri alınamadı', notFound: false }) })
        .finally(() => { if (!cancelled) setLoading(false) })
    }
    return () => { cancelled = true }
  }, [ilSlug, embedded])
  const filteredCities = useMemo(() => {
    const items = citiesData?.items || []
    const needle = q.trim().toLocaleLowerCase('tr')
    if (!needle) return items
    return items.filter((it: any) =>
      trTitleCase(it.city).toLocaleLowerCase('tr').includes(needle)
      || String(it.city || '').toLocaleLowerCase('tr').includes(needle),
    )
  }, [citiesData, q])

  const filteredUnis = useMemo(() => {
    const list = cityDetail?.universities || []
    if (tur === 'ALL') return list
    return list.filter((u: any) => {
      const t = String(u.type || '').toUpperCase()
      return tur === 'DEVLET' ? t.startsWith('DEVLET') : t.includes('VAKIF')
    })
  }, [cityDetail, tur])

  // Reklam sinyali: detayda şehir verisi var; hub'da şehir listesi var (yükleniyor/hata/404 değil).
  // Erken return/dallanmadan ÖNCE, koşulsuz.
  useAdContent(loadedIl === ilSlug && !loading && !error && !notFound && (ilSlug ? !!cityDetail : (citiesData?.items?.length ?? 0) > 0))

  if (ilSlug) {
    // Veri gelmeden geçici ad: slug yerine TR_ILLER'den Türkçe karakterli ad ("adiyaman" → "Adıyaman").
    const cityName = cityDetail?.city || ilAdiFromSlug(ilSlug)
    const displayCity = trTitleCase(cityName)
    const shortCity = trTitleCase(cityName, { shortKibris: true })
    const seoTitle = cityUniTitle(shortCity, TERCIH_YILI)
    const seoDesc = clampDesc(`${displayCity} ilindeki devlet ve vakıf üniversiteleri, fakülteleri ve en yüksek YKS taban puanlı bölümleri — geçmiş yıl YÖK Atlas referans verileri.`)

    return (
      <>
        <BackgroundScene />
        {/* Soft-404 önleme: yalnız gerçek 404'te noindex; ağ/5xx hatasında yok. */}
        <Seo title={seoTitle} description={seoDesc} path={`/universiteler/${ilSlug}`} noindex={notFound} />
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/universiteler" className="btn-ghost text-xs inline-flex items-center gap-1.5">
              <ArrowLeft size={13} /> Tüm Şehirler
            </Link>
            {ilSlug !== 'kibris' && (
              <Link to={`/lgs/${ilSlug}`} className="btn-ghost text-xs inline-flex items-center gap-1.5">
                {displayCity} LGS Liseleri <ArrowRight size={13} />
              </Link>
            )}
          </div>

          {loading ? (
            <div className="text-center py-12"><Loader2 className="animate-spin mx-auto text-accent-400" /></div>
          ) : error || !cityDetail ? (
            <div className="card text-center space-y-3 py-10">
              <p className="text-slate-300">{error || 'Şehir bulunamadı.'}</p>
              <Link to="/universiteler" className="btn-primary text-xs inline-flex items-center gap-1">
                Şehir Rehberine Dön
              </Link>
            </div>
          ) : (
            <>
              <div className="text-center space-y-2">
                <h1 className="text-2xl sm:text-4xl font-display font-bold text-white">
                  {displayCity} <span className="gradient-text">Üniversiteleri ve YKS Taban Puanları</span>
                </h1>
                <p className="text-sm text-slate-400 max-w-2xl mx-auto">
                  {displayCity} genelinde yer alan {cityDetail.uni_count} üniversite ({cityDetail.devlet_count} Devlet, {cityDetail.vakif_count} Vakıf) ve {cityDetail.total_programs} program için geçmiş yıl YÖK Atlas referans taban verileri.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="card !p-3 text-center">
                  <div className="text-[11px] text-slate-400">Üniversite</div>
                  <div className="text-xl font-display font-bold text-white mt-0.5">{cityDetail.uni_count}</div>
                </div>
                <div className="card !p-3 text-center">
                  <div className="text-[11px] text-slate-400">Devlet</div>
                  <div className="text-xl font-display font-bold text-emerald-300 mt-0.5">{cityDetail.devlet_count}</div>
                </div>
                <div className="card !p-3 text-center">
                  <div className="text-[11px] text-slate-400">Vakıf</div>
                  <div className="text-xl font-display font-bold text-amber-300 mt-0.5">{cityDetail.vakif_count}</div>
                </div>
                <div className="card !p-3 text-center">
                  <div className="text-[11px] text-slate-400">Toplam Program</div>
                  <div className="text-xl font-display font-bold text-accent-300 mt-0.5">{cityDetail.total_programs}</div>
                </div>
              </div>

              <div className="card space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display font-semibold text-white flex items-center gap-2">
                    <Landmark size={17} className="text-accent-400" /> {displayCity} Üniversiteleri
                  </h2>
                  <div className="flex gap-1">
                    {(['ALL', 'DEVLET', 'VAKIF'] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTur(t)}
                        className={`px-3 py-1 rounded-lg text-xs border transition ${
                          tur === t
                            ? 'bg-accent-500/20 border-accent-500/40 text-accent-200'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {t === 'ALL' ? 'Tümü' : t === 'DEVLET' ? 'Devlet' : 'Vakıf'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {/* Yuva ızgarada SABİT konumlu kardeş (tam satır, col-span-full): liste değişince yeniden bağlanmaz.
                      Gizliyken DOM reklamsız tabanla aynı. */}
                  {(() => {
                    const card = (u: any) => {
                    const site = safeHref(u.website)
                    const isDevlet = String(u.type || '').toUpperCase().startsWith('DEVLET')
                    return (
                      <div key={u.code} className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-white leading-snug">{u.name}</h3>
                            <span className={`text-[10px] px-2 py-0.5 rounded-full border shrink-0 ${
                              isDevlet
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}>
                              {isDevlet ? 'Devlet' : 'Vakıf'}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 mt-1 flex flex-wrap gap-x-3 gap-y-0.5">
                            {u.district && <span className="inline-flex items-center gap-1"><MapPin size={10} /> {u.district}</span>}
                            {u.founded_year && <span>Kuruluş: {u.founded_year}</span>}
                            <span>{u.department_count} program</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs">
                          <span className="text-[11px] text-slate-500">{u.accreditation || 'YÖK Kayıtlı'}</span>
                          {site && (
                            <a href={site} target="_blank" rel="noopener noreferrer" className="text-accent-300 hover:text-accent-200 inline-flex items-center gap-1">
                              Resmî Site <ExternalLink size={11} />
                            </a>
                          )}
                        </div>
                      </div>
                    )
                    }
                    return (
                      <>
                        {filteredUnis.slice(0, AD_AFTER_UNI).map(card)}
                        <AdInline />
                        {filteredUnis.slice(AD_AFTER_UNI).map(card)}
                      </>
                    )
                  })()}
                </div>
              </div>

              {(cityDetail.top_programs || []).length > 0 && (
                <div className="card space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display font-semibold text-white flex items-center gap-2">
                      <GraduationCap size={17} className="text-emerald-300" />
                      {displayCity} En Yüksek Taban Puanlı Bölümler {cityDetail.data_yili ? `(${cityDetail.data_yili} Verisi)` : ''}
                    </h2>
                    <Link to="/oneriler" className="text-xs text-accent-300 hover:text-accent-200">
                      Sıralamana göre filtrele →
                    </Link>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm min-w-[580px]">
                      <thead>
                        <tr className="text-[10px] text-slate-500 uppercase text-left border-b border-white/5">
                          <th className="py-2 pr-2">Bölüm & Üniversite</th>
                          <th className="py-2 px-2">Puan Türü</th>
                          <th className="py-2 px-2 text-right">Taban</th>
                          <th className="py-2 px-2 text-right">Sıra</th>
                          <th className="py-2 pl-2 text-right">Kont.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cityDetail.top_programs.map((p: any) => (
                          <tr key={p.department_code} className="border-b border-white/5 last:border-0 hover:bg-white/5">
                            <td className="py-2 pr-2">
                              <div className="font-medium text-white">
                                {p.dept_slug ? (
                                  <Link to={`/bolum/${p.dept_slug}`} className="hover:text-accent-300 transition">
                                    {p.department_name}
                                  </Link>
                                ) : p.department_name}
                              </div>
                              <div className="text-xs text-slate-400">
                                {p.university_name} {p.scholarship && trIcerir(p.scholarship, 'burs', 'ücretsiz') ? `· ${p.scholarship}` : ''}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-xs text-slate-400">{p.score_type || '—'}</td>
                            <td className="py-2 px-2 text-right font-mono text-accent-300">
                              {p.base_score != null ? Number(p.base_score).toFixed(2) : '—'}
                            </td>
                            <td className="py-2 px-2 text-right font-mono text-cyber-cyan text-xs">
                              {p.base_rank != null ? Number(p.base_rank).toLocaleString('tr-TR') : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right text-slate-400 text-xs">{p.quota ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
                <Info size={12} /> Sıralama ve puanlar geçmiş yıl YÖK Atlas/ÖSYM yerleşme verilerine dayanan referans göstergeleridir.
              </div>
            </>
          )}
        </div>
      </>
    )
  }

  return (
    <>
      <BackgroundScene />
      <Seo
        title={`81 İlde Üniversiteler ve Taban Puanları ${TERCIH_YILI} | UniSense`}
        description={clampDesc("Türkiye'deki 81 il ve KKTC üniversiteleri: şehir şehir devlet ve vakıf üniversite sayıları, program rehberi ve YKS taban puanları.")}
        path="/universiteler"
      />
      <div className="space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl md:text-4xl font-display font-bold text-white">
            Şehirlere Göre <span className="gradient-text">Üniversiteler</span>
          </h1>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            Türkiye&apos;deki 81 il ve Kıbrıs üniversitelerini şehre göre incele; devlet/vakıf dağılımını ve en yüksek taban puanlı bölümleri keşfet.
          </p>
        </div>

        {citiesData && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-3xl mx-auto">
            <div className="card !p-3 text-center">
              <div className="text-[11px] text-slate-400">Şehir / Bölge</div>
              <div className="text-lg font-bold text-white">{citiesData.total_cities}</div>
            </div>
            <div className="card !p-3 text-center">
              <div className="text-[11px] text-slate-400">Üniversite</div>
              <div className="text-lg font-bold text-accent-300">{citiesData.total_unis}</div>
            </div>
            <div className="card !p-3 text-center">
              <div className="text-[11px] text-slate-400">Devlet</div>
              <div className="text-lg font-bold text-emerald-300">{citiesData.total_devlet}</div>
            </div>
            <div className="card !p-3 text-center">
              <div className="text-[11px] text-slate-400">Vakıf</div>
              <div className="text-lg font-bold text-amber-300">{citiesData.total_vakif}</div>
            </div>
          </div>
        )}

        <div className="relative max-w-md mx-auto">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Şehir ara — örn: İstanbul, Ankara, İzmir…"
            className="input-glass !pl-9"
          />
        </div>

        {loading ? (
          <div className="text-center py-10"><Loader2 className="animate-spin mx-auto text-accent-400" /></div>
        ) : error ? (
          <div className="card text-center text-rose-300">⚠️ {error}</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {(() => {
              const cityCard = (c: any) => (
              <Link
                key={c.slug}
                to={`/universiteler/${c.slug}`}
                className="card glass-hover p-4 flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white flex items-center gap-2">
                    <Building2 size={15} className="text-accent-300 shrink-0" />
                    <span className="truncate">{trTitleCase(c.city)}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-1 flex flex-wrap gap-x-2">
                    <span>{c.uni_count} üniversite</span>
                    <span>· {c.devlet_count} Devlet / {c.vakif_count} Vakıf</span>
                    <span>· {c.program_count} program</span>
                  </div>
                </div>
                <ArrowRight size={15} className="text-slate-500 group-hover:text-accent-300 transition shrink-0" />
              </Link>
              )
              // Yuva sabit konumlu kardeş (col-span-full): liste/arama değişince yeniden bağlanmaz.
              return (
                <>
                  {filteredCities.slice(0, AD_AFTER_CITY).map(cityCard)}
                  <AdInline />
                  {filteredCities.slice(AD_AFTER_CITY).map(cityCard)}
                </>
              )
            })()}
          </div>
        )}
      </div>
    </>
  )
}
