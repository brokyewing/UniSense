import { useState, useEffect, useMemo } from 'react'
import { Link, useParams, useNavigate } from 'react-router-dom'
import {
  GitCompare, ArrowLeft, ArrowRight, Scale, Building2, Loader2, Sparkles, Info,
} from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import Seo from '../components/Seo'
import { apiFetch } from '../lib/api'
import AdInline from '../components/AdInline'
import { useAdContent } from '../lib/adContent'
import { TERCIH_YILI } from '../lib/donem'
import { miEki, POPULAR_VS_SLUGS } from '../lib/trFormat'
import { vsTitle, clampDesc } from '../lib/seoTitle'

const AD_AFTER_PAIR = 14

function fmtRank(n: number | null | undefined): string {
  return n != null ? Number(n).toLocaleString('tr-TR') : '—'
}

export default function BolumVs() {
  const { vsSlug } = useParams<{ vsSlug?: string }>()
  const nav = useNavigate()

  const [pairs, setPairs] = useState<any[]>([])
  const [allGuides, setAllGuides] = useState<any[]>([])
  const [detail, setDetail] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  // Verinin hangi vsSlug için yüklendiği (hub = undefined); eski çiftin verisi reklam sinyali açmasın.
  const [loadedVs, setLoadedVs] = useState<string | undefined>()
  const [pickA, setPickA] = useState('bilgisayar-muhendisligi')
  const [pickB, setPickB] = useState('yazilim-muhendisligi')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    setNotFound(false)
    if (vsSlug) {
      apiFetch(`/api/v1/bolum-karsilastir/${encodeURIComponent(vsSlug)}`)
        .then((d) => { if (!cancelled) { setDetail(d); setLoadedVs(vsSlug) } })
        .catch((e) => {
          if (cancelled) return
          // Kodsuz 404 = API dışı/proxy 404'ü — "kayıt yok" sayma, noindex yok.
          const yok = e?.status === 404 && e?.code === 'not_found'
          setNotFound(yok)
          setError(yok ? 'Karşılaştırılacak bölüm çifti bulunamadı.' : (e?.message || 'Veri alınamadı'))
        })
        .finally(() => { if (!cancelled) setLoading(false) })
    } else {
      setDetail(null)
      Promise.all([
        apiFetch('/api/v1/bolum-karsilastir').catch(() => ({ items: [] })),
        apiFetch('/api/v1/bolumler').catch(() => ({ items: [] })),
      ])
        .then(([pRes, gRes]) => {
          if (cancelled) return
          setPairs(pRes?.items?.length ? pRes.items : POPULAR_VS_SLUGS.map(([a, b, na, nb]) => ({
            vs_slug: `${a}-vs-${b}`, slug_a: a, slug_b: b, name_a: na, name_b: nb,
          })))
          setAllGuides(gRes?.items || [])
          setLoadedVs(undefined)
        })
        .catch((e) => { if (!cancelled) setError(e?.message || 'Veri alınamadı') })
        .finally(() => { if (!cancelled) setLoading(false) })
    }
    return () => { cancelled = true }
  }, [vsSlug])

  const customValid = useMemo(() => pickA && pickB && pickA !== pickB, [pickA, pickB])

  // Reklam sinyali: detayda a+b verisi var; hub'da liste render edildi (yükleniyor/hata değil).
  // Erken return/dallanmadan ÖNCE, koşulsuz.
  useAdContent(
    loadedVs === vsSlug && !loading && !error && !notFound && (vsSlug ? !!(detail?.a && detail?.b) : true),
  )

  if (vsSlug) {
    const a = detail?.a
    const b = detail?.b
    const title = a && b
      ? vsTitle(a.name, b.name, TERCIH_YILI, `${a.name} ${miEki(a.name)} ${b.name} ${miEki(b.name)}?`)
      : `Bölüm Karşılaştırma ${TERCIH_YILI} | UniSense`
    const desc = clampDesc(a && b
      ? `${a.name} ile ${b.name} bölümlerini taban sıralama, kontenjan, devlet/vakıf programı ve iş alanları açısından yan yana karşılaştır.`
      : 'İki üniversite bölümünü taban puanları, başarı sıralamaları ve mezun çalışma alanlarına göre karşılaştır.')
    // Soft-404 önleme: yalnız gerçek 404 / kayıt yok; ağ-5xx hatasında noindex YOK.
    const gone = notFound || (!loading && !error && (!a || !b))

    return (
      <>
        <BackgroundScene />
        <Seo title={title} description={desc} path={`/bolum-karsilastir/${vsSlug}`} noindex={gone} />
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link to="/bolum-karsilastir" className="btn-ghost text-xs inline-flex items-center gap-1.5">
              <ArrowLeft size={13} /> Tüm Karşılaştırmalar
            </Link>
            <Link to="/bolum" className="btn-ghost text-xs inline-flex items-center gap-1.5">
              Tüm Bölümler <ArrowRight size={13} />
            </Link>
          </div>

          {loading ? (
            <div className="text-center py-12"><Loader2 className="animate-spin mx-auto text-accent-400" /></div>
          ) : error || !detail || !a || !b ? (
            <div className="card text-center py-10 space-y-3">
              <p className="text-slate-300">{error || 'Karşılaştırma verisi bulunamadı.'}</p>
              <Link to="/bolum-karsilastir" className="btn-primary text-xs inline-flex items-center gap-1">
                Karşılaştırma Merkezine Dön
              </Link>
            </div>
          ) : (
            <>
              <div className="text-center space-y-2">
                <h1 className="text-2xl sm:text-4xl font-display font-bold text-white">
                  {a.name} {miEki(a.name)}{' '}
                  <span className="gradient-text">{b.name}</span> {miEki(b.name)}?
                </h1>
                <p className="text-sm text-slate-400 max-w-2xl mx-auto">
                  Taban başarı sıralamaları, kontenjan toplamları, devlet/vakıf dağılımı ve kariyer alanlarıyla {a.name} ve {b.name} karşılaştırması
                  {detail.data_yili ? ` (${detail.data_yili} YÖK Atlas referans verisi)` : ''}.
                </p>
                {Array.isArray(detail.sample_compare_codes) && detail.sample_compare_codes.length >= 2 && (
                  <div className="pt-1">
                    <Link
                      to={`/karsilastir?d=${detail.sample_compare_codes.join(',')}`}
                      className="btn-primary text-xs inline-flex items-center gap-1.5"
                    >
                      <Sparkles size={13} /> Örnek Üniversite Programlarını Karşılaştır
                    </Link>
                  </div>
                )}
              </div>

              {/* Yan Yana Sayısal Karşılaştırma Tablosu */}
              <div className="card space-y-3">
                <h2 className="font-display font-semibold text-white flex items-center gap-2 text-base">
                  <Scale size={16} className="text-accent-300" /> Sayısal Özet Karşılaştırma
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm min-w-[480px]">
                    <thead>
                      <tr className="border-b border-white/10 text-left">
                        <th className="py-2 pr-3 text-xs text-slate-400 uppercase w-36">Ölçüt</th>
                        <th className="py-2 px-3 text-white font-semibold">
                          <Link to={`/bolum/${a.slug}`} className="hover:text-accent-300 transition">{a.name}</Link>
                        </th>
                        <th className="py-2 pl-3 text-white font-semibold">
                          <Link to={`/bolum/${b.slug}`} className="hover:text-accent-300 transition">{b.name}</Link>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      <tr>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">Puan Türü</td>
                        <td className="py-2.5 px-3 text-slate-200">{(a.score_types || []).join(', ') || '—'}</td>
                        <td className="py-2.5 pl-3 text-slate-200">{(b.score_types || []).join(', ') || '—'}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">Toplam Program</td>
                        <td className="py-2.5 px-3 font-mono text-accent-300">{a.program_count}</td>
                        <td className="py-2.5 pl-3 font-mono text-accent-300">{b.program_count}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">Devlet / Vakıf</td>
                        <td className="py-2.5 px-3 text-slate-200">{a.devlet_count} Devlet · {a.vakif_count} Vakıf</td>
                        <td className="py-2.5 pl-3 text-slate-200">{b.devlet_count} Devlet · {b.vakif_count} Vakıf</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">En Yüksek Taban Sıra</td>
                        <td className="py-2.5 px-3 font-mono text-emerald-300">{fmtRank(a.best_rank)}</td>
                        <td className="py-2.5 pl-3 font-mono text-emerald-300">{fmtRank(b.best_rank)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">Taban Sıra Tavanı</td>
                        <td className="py-2.5 px-3 font-mono text-cyber-cyan">{fmtRank(a.lowest_rank)}</td>
                        <td className="py-2.5 pl-3 font-mono text-cyber-cyan">{fmtRank(b.lowest_rank)}</td>
                      </tr>
                      <tr>
                        <td className="py-2.5 pr-3 text-xs text-slate-400">Toplam Kontenjan</td>
                        <td className="py-2.5 px-3 font-mono text-white">{fmtRank(a.total_quota)}</td>
                        <td className="py-2.5 pl-3 font-mono text-white">{fmtRank(b.total_quota)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* İki Bölüm Özeti + En Yüksek Puanlı 5 Üniversite */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[a, b].map((side: any) => (
                  <div key={side.slug} className="card space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display font-bold text-lg text-white">{side.name}</h2>
                      <Link to={`/bolum/${side.slug}`} className="text-xs text-accent-300 hover:text-accent-200 shrink-0">
                        Tam Rehber →
                      </Link>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">{side.summary}</p>
                    <div className="pt-2 border-t border-white/5 space-y-1.5">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                        En Yüksek Tabanlı İlk 5 Program
                      </div>
                      {(side.top_programs || []).map((p: any) => (
                        <div key={p.department_code} className="flex items-center justify-between gap-2 text-xs py-1 border-b border-white/5 last:border-0">
                          <div className="min-w-0">
                            <div className="text-slate-200 truncate flex items-center gap-1">
                              <Building2 size={11} className="text-slate-500 shrink-0" />
                              <span className="truncate">{p.university_name}</span>
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {p.city}{p.scholarship && /burs/i.test(p.scholarship) ? ` · ${p.scholarship}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0 font-mono">
                            <div className="text-accent-300">{p.base_score != null ? Number(p.base_score).toFixed(2) : '—'}</div>
                            <div className="text-[10px] text-cyber-cyan">{fmtRank(p.base_rank)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <AdInline />

              <div className="text-[11px] text-slate-500 text-center flex items-center justify-center gap-1.5">
                <Info size={12} /> Paylaşılan sıralamalar geçmiş yıl YÖK Atlas/ÖSYM yerleşme verilerine dayanan referans değerleridir.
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
        title={`Bölüm Karşılaştırma ${TERCIH_YILI} — Hangisini Seçmeli? | UniSense`}
        description="En çok kararsız kalınan üniversite bölümlerini yan yana karşılaştır: Bilgisayar mı Yazılım mı, Tıp mı Diş Hekimliği mi, Hukuk mu Psikoloji mi?"
        path="/bolum-karsilastir"
      />
      <div className="space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-3xl md:text-4xl font-display font-bold text-white">
            Bölüm <span className="gradient-text">Karşılaştırma</span> Rehberi
          </h1>
          <p className="text-sm text-slate-400 max-w-xl mx-auto">
            İki üniversite bölümünü taban sıralamaları, kontenjanları ve kariyer alanlarıyla yan yana incele; kararını gerçek verilerle ver.
          </p>
        </div>

        {/* Serbest İkili Bölüm Seçici */}
        {allGuides.length > 0 && (
          <div className="card space-y-3 max-w-3xl mx-auto">
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              <GitCompare size={16} className="text-accent-300" /> İstediğin İki Bölümü Karşılaştır
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                aria-label="Birinci bölüm"
                value={pickA}
                onChange={(e) => setPickA(e.target.value)}
                className="input-glass text-sm"
              >
                {allGuides.map((g: any) => (
                  <option key={g.slug} value={g.slug}>{g.name}</option>
                ))}
              </select>
              <select
                aria-label="İkinci bölüm"
                value={pickB}
                onChange={(e) => setPickB(e.target.value)}
                className="input-glass text-sm"
              >
                {allGuides.map((g: any) => (
                  <option key={g.slug} value={g.slug}>{g.name}</option>
                ))}
              </select>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={!customValid}
                onClick={() => customValid && nav(`/bolum-karsilastir/${pickA}-vs-${pickB}`)}
                className="btn-primary text-xs inline-flex items-center gap-1.5 disabled:opacity-40"
              >
                Bölümleri Karşılaştır <ArrowRight size={13} />
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="text-center py-10"><Loader2 className="animate-spin mx-auto text-accent-400" /></div>
        ) : error ? (
          <div className="card text-center text-rose-300">⚠️ {error}</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(() => {
              const pairCard = (p: any) => (
              <Link
                key={p.vs_slug}
                to={`/bolum-karsilastir/${p.vs_slug}`}
                className="card glass-hover p-4 flex items-center justify-between gap-3 group"
              >
                <div className="min-w-0">
                  <div className="font-semibold text-white text-sm">
                    {p.name_a} {miEki(p.name_a)} {p.name_b} {miEki(p.name_b)}?
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5 truncate">
                    Taban sıralama, kontenjan ve mezuniyet karşılaştırması
                  </div>
                </div>
                <ArrowRight size={15} className="text-slate-500 group-hover:text-accent-300 transition shrink-0" />
              </Link>
              )
              // Yuva sabit konumlu kardeş (col-span-full): liste değişince yeniden bağlanmaz.
              return (
                <>
                  {pairs.slice(0, AD_AFTER_PAIR).map(pairCard)}
                  <AdInline />
                  {pairs.slice(AD_AFTER_PAIR).map(pairCard)}
                </>
              )
            })()}
          </div>
        )}
      </div>
    </>
  )
}
