import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, BookMarked } from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import Seo from '../components/Seo'
import { apiFetch } from '../lib/api'
import AdInline from '../components/AdInline'
import { useAdContent } from '../lib/adContent'
import { ozetTitle, clampDesc } from '../lib/seoTitle'

// Bir slug için gelen yanıt: kart bulundu, gerçek "kayıt yok" (missing) ya da ağ/5xx hatası (ikisi de değil).
// Sonuç hangi slug için geldiğini taşır; böylece SPA'da slug değişince bayat durum gösterilmez.
type Sonuc = { slug: string | undefined; kart: any | null; missing: boolean }

// Tek formül/özet kartının kalıcı sayfası — paylaşılabilir + SEO landing.
// Prerender bu rotayı içerik gömülü statik HTML olarak da üretir (crawler için).
export default function OzetDetay() {
  const { slug } = useParams()
  const [sonuc, setSonuc] = useState<Sonuc | null>(null)
  // Yalnız GÜNCEL slug'ın sonucu geçerlidir; değilse yükleniyor sayılır.
  const cur = sonuc && sonuc.slug === slug ? sonuc : null
  const kart = cur?.kart ?? null
  // Gerçek "kayıt yok" (yanıt geldi, slug listede yok) - yalnız bu durumda noindex; ağ/5xx hatasında DEĞİL.
  const missing = !!cur?.missing
  const loading = !cur
  const notFound = !!cur && !kart
  // Kartlar (kart.ilgili) başlık göstermek için listeyi de tutar.
  const [tumu, setTumu] = useState<any[]>([])

  useEffect(() => {
    let live = true
    apiFetch('/api/v1/ozet-kartlar')
      .then((d) => {
        if (!live) return
        const liste: any[] = d.kartlar || []
        const k = liste.find((x: any) => x.slug === slug)
        setTumu(liste)
        setSonuc({ slug, kart: k || null, missing: !k })
      })
      .catch(() => { if (live) setSonuc({ slug, kart: null, missing: false }) })
    return () => { live = false }
  }, [slug])

  const baslikOf = (s: string) => tumu.find((x: any) => x.slug === s)?.baslik

  // Reklam sinyali: yalnız GÜNCEL slug'ın kartı yüklendiğinde (yükleniyor / gerçek "kayıt yok" / ağ hatası değil).
  // Erken return olmayan bu bileşende de hook'lar koşulsuz ve en üst düzeyde.
  useAdContent(!!cur && !!cur.kart && !cur.missing)

  return (
    <>
      <BackgroundScene />
      {kart && (() => {
        const seoT = ozetTitle(kart.baslik, kart.ders)
        const rawD = `${kart.ozet} ${kart.ders} (${kart.konu}) temel formülleri, kuralları ve sınav ipuçları — YKS, LGS ve KPSS için ücretsiz konu özeti.`
        const seoD = clampDesc(rawD)
        return <Seo title={seoT} description={seoD} path={`/ozet/${slug}`} />
      })()}
      {/* Seo head'i kalıcı değiştirir (temizlik yok): kart yoksa da güncel slug için render edilir ki bayat robots/başlık kalmasın.
          Yalnız gerçek "kayıt yok" noindex alır; ağ hatasında index kalır. */}
      {/* Ağ hatasında başlık/açıklama verilmez: prerender'ın başlığı ezilmez, robots index kalır. */}
      {notFound && (
        <Seo
          title={missing ? 'Özet Bulunamadı | UniSense' : undefined}
          path={`/ozet/${slug}`}
          noindex={missing}
        />
      )}
      <div className="space-y-4">
        <Link to="/ozetler" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-amber-300">
          <ArrowLeft size={15} /> Tüm formül özetleri
        </Link>

        {loading ? (
          <div className="text-center py-10"><Loader2 className="animate-spin mx-auto text-amber-400" /></div>
        ) : notFound ? (
          <div className="card text-center py-8">
            <p className="text-sm text-slate-400">
              {missing ? 'Bu özet bulunamadı.' : 'Bu özet şu an yüklenemedi. Biraz sonra tekrar dene.'}
            </p>
            <Link to="/ozetler" className="text-amber-300 text-sm">← Formül özetlerine dön</Link>
          </div>
        ) : (
          <div className="card">
            <div className="text-[11px] uppercase tracking-wider text-amber-300/80 font-semibold mb-1">
              {kart.ders} · {kart.seviye}
            </div>
            <h1 className="text-2xl font-display font-bold text-white flex items-center gap-2">
              <BookMarked size={20} className="text-amber-300" /> {kart.baslik}
            </h1>
            <p className="text-slate-400 text-sm mt-1">{kart.ozet}</p>
            <ul className="mt-4 space-y-1.5">
              {(kart.maddeler || []).map((m: any, i: number) => (
                <li key={i} className="text-[14px] font-mono text-slate-100 bg-white/[0.03] border border-white/8 rounded-lg px-3 py-2">{m}</li>
              ))}
            </ul>

            {kart.aciklama?.length > 0 && (
              <section className="mt-6">
                <h2 className="text-lg font-display font-bold text-white mb-2">Konu anlatımı</h2>
                <div className="space-y-3">
                  {kart.aciklama.map((p: string, i: number) => (
                    <p key={i} className="text-sm text-slate-300 leading-relaxed">{p}</p>
                  ))}
                </div>
              </section>
            )}

            {/* Yuva: çözümlü örnekler bölümünün SONUNDA (örnek dizisini bölmez); örnek yoksa "Konu anlatımı"ndan sonra. */}
            {!(kart.ornekler?.length > 0) && <AdInline />}

            {kart.ornekler?.length > 0 && (
              <section className="mt-6">
                <h2 className="text-lg font-display font-bold text-white mb-2">Çözümlü örnekler</h2>
                <div className="space-y-3">
                  {kart.ornekler.map((o: any, i: number) => (
                    <div key={i} className="bg-white/[0.03] border border-white/8 rounded-lg px-3 py-3">
                      <h3 className="text-sm font-semibold text-amber-300 mb-1">Örnek {i + 1}</h3>
                      <p className="text-sm text-slate-100">{o.soru}</p>
                      <ol className="list-decimal list-inside mt-2 space-y-1 text-sm text-slate-300">
                        {(o.cozum || []).map((s: string, j: number) => <li key={j}>{s}</li>)}
                      </ol>
                      <p className="mt-2 text-sm text-white"><strong>Cevap:</strong> {o.cevap}</p>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {kart.ornekler?.length > 0 && <AdInline />}

            {kart.sik_hatalar?.length > 0 && (
              <section className="mt-6">
                <h2 className="text-lg font-display font-bold text-white mb-2">Sık yapılan hatalar</h2>
                <ul className="list-disc list-inside space-y-1 text-sm text-slate-300">
                  {kart.sik_hatalar.map((h: string, i: number) => <li key={i}>{h}</li>)}
                </ul>
              </section>
            )}

            {kart.ilgili?.length > 0 && (
              <section className="mt-6">
                <h2 className="text-lg font-display font-bold text-white mb-2">İlgili özetler</h2>
                <ul className="space-y-1 text-sm">
                  {kart.ilgili.map((s: string) => (
                    <li key={s}>
                      <Link to={`/ozet/${s}`} className="text-amber-300 hover:underline">{baslikOf(s) || s}</Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <div className="text-[11px] text-slate-600 mt-4">
              Temel formül seçkisidir — her zaman kendi kaynağınla teyit et.
            </div>
          </div>
        )}
      </div>
    </>
  )
}
