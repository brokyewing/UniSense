import { Fragment, useState, useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Loader2, ArrowLeft, Building2, MapPin, GraduationCap } from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import Seo from '../components/Seo'
import { apiFetch } from '../lib/api'
import AdInline, { useInlineAdVisible } from '../components/AdInline'
import { useAdContent } from '../lib/adContent'
import { POPULAR_VS_SLUGS, miEki, trIcerir } from '../lib/trFormat'
import { TERCIH_YILI } from '../lib/donem'
import { bolumTitle, clampDesc } from '../lib/seoTitle'
import { satirTipi, satirParcalari, rehberOzet } from '../../scripts/lib/rehber.mjs'

// İçerik içi reklam yuvası: program tablosunun bu kadar satırından sonra.
const AD_AFTER = 8

/** Rehber metni → JSX. Satır sınıflaması ve satır içi ayrıştırma prerender ile ORTAK (scripts/lib/rehber.mjs). */
function renderContent(content: any) {
  const lines = (content || '').split('\n')
  const out: any[] = []
  let list: any[] = []
  const flush = (key: any) => {
    if (list.length) {
      out.push(<ul key={`ul${key}`} className="list-disc pl-5 space-y-0.5 my-1.5 text-slate-300">{list}</ul>)
      list = []
    }
  }
  lines.forEach((raw: any, i: number) => {
    const { tip, metin } = satirTipi(raw)
    if (tip === 'bos') { flush(i); return }
    if (tip === 'madde') {
      list.push(<li key={i}>{inline(metin)}</li>)
      return
    }
    flush(i)
    if (tip === 'hr') {
      out.push(<hr key={i} className="border-white/10 my-3" />)
    } else if (tip === 'baslik') {
      out.push(<h2 key={i} className="text-sm font-semibold text-white mt-4 mb-1">{inline(metin)}</h2>)
    } else {
      out.push(<p key={i} className="text-sm text-slate-300 leading-relaxed my-1">{inline(metin)}</p>)
    }
  })
  flush('end')
  return out
}
function inline(text: string) {
  return satirParcalari(text).map((p, i) =>
    p.t === 'b' ? <strong key={i} className="text-white">{p.v}</strong>
      : p.t === 'em' ? <em key={i}>{p.v}</em>
        : p.v)
}
export default function BolumDetay() {
  const { slug } = useParams()
  const [data, setData] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notFound, setNotFound] = useState(false)
  // Verinin hangi slug için yüklendiği (reklam sinyali eski slug'ın verisiyle açılmasın).
  const [loadedSlug, setLoadedSlug] = useState<string | undefined>()
  const [il, setIl] = useState('')
  const [tur, setTur] = useState('all')

  useEffect(() => {
    let cancelled = false
    setLoading(true); setError(''); setNotFound(false)
    apiFetch(`/api/v1/bolum/${slug}`)
      .then((d) => { if (!cancelled) { setData(d); setLoadedSlug(slug) } })
      .catch((e) => {
        if (cancelled) return
        // Kodsuz 404 = API dışı/proxy 404'ü — "kayıt yok" sayma, noindex yok.
        const yok = e?.status === 404 && e?.code === 'not_found'
        setNotFound(yok)
        setError(yok ? 'Bu bölüm için henüz rehber yok.' : e.message)
      })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [slug])

  const programs = useMemo(() => {
    if (!data) return []
    const ilf = il.trim().toLocaleLowerCase('tr')
    return data.programs.filter((p: any) => {
      if (ilf && !p.city.toLocaleLowerCase('tr').includes(ilf)) return false
      if (tur !== 'all' && !(p.university_type || '').toLocaleLowerCase('tr').startsWith(tur.toLocaleLowerCase('tr'))) return false
      return true
    })
  }, [data, il, tur])

  // Reklam sinyali: yalnız içerik yüklenmişse (yükleniyor/hata/404 değil). Erken return'lerden ÖNCE.
  useAdContent(loadedSlug === slug && !loading && !error && !notFound && !!data)
  // Yuva bu yol ziyaretinde görünecek mi (tablo bölme kararı). Koşulsuz, erken return'lerden önce.
  const adVisible = useInlineAdVisible()

  if (loading) return <div className="text-center py-16"><Loader2 className="animate-spin mx-auto text-accent-400" /></div>
  if (error) return (
    <div className="max-w-2xl mx-auto card text-center py-10">
      {/* Soft-404 önleme: yalnız gerçek 404'te noindex; ağ/5xx hatasında dizin durumu korunur. */}
      <Seo title={notFound ? 'Bölüm Bulunamadı | UniSense' : undefined} path={`/bolum/${slug}`} noindex={notFound} />
      <p className="text-slate-300 mb-4">{error}</p>
      <Link to="/bolum" className="btn-ghost inline-flex items-center gap-2"><ArrowLeft size={14} /> Bölüm Rehberine Dön</Link>
    </div>
  )

  // Tablo yalnız yuva bu yol ziyaretinde GERÇEKTEN görünecekse, ilk AD_AFTER satırdan sonra bölünür.
  // Aksi halde (bayrak/rıza yok, ray görünür ekran, harcanmış yol) tek tablo: DOM reklamsız tabanla aynı.
  const chunks: any[][] = adVisible ? [programs.slice(0, AD_AFTER), programs.slice(AD_AFTER)] : [programs]
  const tabanlilar = programs.filter((p: any) => p.base_score != null)
  const seoTitle = bolumTitle(data.name, TERCIH_YILI)
  const rawDesc = `${data.name} ${TERCIH_YILI} taban puanları, başarı sıralamaları ve kontenjanları (${data.program_count} program). Bölüm dersleri, ne iş yapar ve mezun çalışma alanları.`
  const seoDesc = clampDesc(rawDesc)
  const cleanSummary = rehberOzet(data.content).slice(0, 320) || seoDesc
  const bolumLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: 'https://www.unisense.com.tr/' },
          { '@type': 'ListItem', position: 2, name: 'Bölüm Rehberi', item: 'https://www.unisense.com.tr/bolum' },
          { '@type': 'ListItem', position: 3, name: data.name, item: `https://www.unisense.com.tr/bolum/${slug}` },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `${data.name} taban puanları ve başarı sıralaması ${TERCIH_YILI} nedir?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `Türkiye genelinde ${data.name} eğitimi veren ${data.program_count} üniversite programının güncel YÖK Atlas ve ÖSYM taban puanlarını, başarı sıralamalarını ve kontenjanlarını UniSense üzerinde karşılaştırabilirsiniz.`,
            },
          },
          {
            '@type': 'Question',
            name: `${data.name} mezunları ne iş yapar ve nerede çalışır?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: cleanSummary,
            },
          },
        ],
      },
    ],
  }

  return (
    <>
      <BackgroundScene />
      <Seo
        title={seoTitle}
        description={seoDesc}
        path={`/bolum/${slug}`}
        jsonLd={bolumLd}
      />
      <div className="space-y-5">
        <Link to="/bolum" className="text-xs text-slate-400 hover:text-accent-300 inline-flex items-center gap-1">
          <ArrowLeft size={12} /> Bölüm Rehberi
        </Link>

        <div>
          <h1 className="text-3xl md:text-4xl font-display font-bold text-white mb-1">{data.name}</h1>
          <p className="text-sm text-slate-500">{data.program_count} üniversite programı</p>
        </div>

        {/* Tanıtım içeriği */}
        <div className="card">
          {renderContent(data.content)}
          <p className="text-[10px] text-slate-600 mt-4 pt-3 border-t border-white/5">
            Tanıtım yapay zekâ ile özetlenmiştir; resmi bilgi için ilgili üniversiteye danışın.
          </p>
        </div>

        {/* Taban puan tablosu */}
        <div className="card space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="font-semibold text-white flex items-center gap-2">
              <GraduationCap size={16} className="text-accent-300" />
              {data.name} Taban Puanları {data.data_yili && <span className="text-xs text-slate-500 font-normal">({data.data_yili} yerleştirme)</span>}
            </h2>
            <div className="flex gap-2">
              <input value={il} onChange={(e) => setIl(e.target.value)} placeholder="Şehir"
                className="input-glass !py-1.5 !w-28 text-xs" />
              <select value={tur} onChange={(e) => setTur(e.target.value)} className="input-glass !py-1.5 !w-24 text-xs">
                <option value="all">Tümü</option>
                <option value="Devlet">Devlet</option>
                <option value="Vakıf">Vakıf</option>
              </select>
            </div>
          </div>

          <div className="text-xs text-slate-500">
            {tabanlilar.length} programın tabanı var{programs.length - tabanlilar.length > 0 ? ` · ${programs.length - tabanlilar.length} program geçen yıl boş/veri yok` : ''}
          </div>

          {chunks.map((rows: any[], ci: number) => (
          <Fragment key={ci}>
          {ci > 0 && <AdInline />}
          {(ci === 0 || rows.length > 0) && <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <thead>
                <tr className="text-[10px] text-slate-500 uppercase text-left border-b border-white/5">
                  <th className="py-2 pr-2">Üniversite</th>
                  <th className="py-2 px-2">Şehir</th>
                  <th className="py-2 px-2 text-right">Taban</th>
                  <th className="py-2 px-2 text-right">Sıra</th>
                  <th className="py-2 pl-2 text-right">Kont.</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p: any) => (
                  <tr key={p.department_code} className="border-b border-white/5 last:border-0 hover:bg-white/5">
                    <td className="py-2 pr-2">
                      <div className="text-slate-200 flex items-center gap-1.5">
                        <Building2 size={11} className="text-slate-500 shrink-0" />
                        <span className="truncate">{p.university_name}</span>
                      </div>
                      <div className="flex gap-1.5 mt-0.5">
                        {p.scholarship && trIcerir(p.scholarship, 'burslu', 'ücretsiz') && (
                          <span className="text-[9px] text-emerald-300">🎓 {p.scholarship}</span>
                        )}
                        {p.education_language && p.education_language !== 'Türkçe' && (
                          <span className="text-[9px] text-sky-300">{p.education_language}</span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 px-2 text-slate-400 text-xs">{p.city}</td>
                    <td className="py-2 px-2 text-right font-mono text-accent-300">{p.base_score != null ? p.base_score.toFixed(2) : '—'}</td>
                    <td className="py-2 px-2 text-right font-mono text-cyber-cyan text-xs">{p.base_rank != null ? p.base_rank.toLocaleString('tr') : '—'}</td>
                    <td className="py-2 pl-2 text-right text-slate-500 text-xs">{p.quota ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}
          </Fragment>
          ))}
          {programs.length === 0 && <div className="text-center text-slate-500 text-sm py-4">Bu filtreyle program yok.</div>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/pusula" className="btn-ghost text-sm inline-flex items-center gap-1.5">
            <MapPin size={13} /> Sana uygun mu? İlgi Pusulası
          </Link>
          <Link to="/universiteler" className="btn-ghost text-sm inline-flex items-center gap-1.5">
            Şehirlere Göre Üniversiteler
          </Link>
        </div>

        {(() => {
          const vsMatches = POPULAR_VS_SLUGS.filter(([a, b]) => a === slug || b === slug)
          if (!vsMatches.length) return null
          return (
            <div className="card !p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-300">Bu Bölümü Şunlarla Karşılaştır</div>
              <div className="flex flex-wrap gap-2">
                {vsMatches.map(([a, b, na, nb]) => (
                  <Link
                    key={`${a}-vs-${b}`}
                    to={`/bolum-karsilastir/${a}-vs-${b}`}
                    className="px-3 py-1.5 rounded-lg text-xs bg-white/5 hover:bg-accent-500/15 border border-white/10 hover:border-accent-500/35 text-slate-200 transition"
                  >
                    {na} {miEki(na)} {nb} {miEki(nb)}?
                  </Link>
                ))}
              </div>
            </div>
          )
        })()}
      </div>
    </>
  )
}
