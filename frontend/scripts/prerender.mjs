/**
 * Post-build prerender/SSG — CSR SPA'yı arama motorlarına açar.
 * `vite build` sonrası çalışır: her rota için doğru <head> meta'sı + Schema.org
 * JSON-LD + taranabilir semantik HTML (<h1>, özet, iç linkler) ve 631 URL'lik
 * sitemap.xml üretir.
 *
 * Fail-safe: veri okunamazsa (Vercel kök dizin farklıysa) statik rota meta'sı +
 * temel sitemap yine yazılır; build ASLA kırılmaz.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clampDesc, bolumTitle, ozetTitle, vsTitle, cityUniTitle, lgsCityTitle, miEki } from './lib/seo-text.mjs'
import { rehberHtml, rehberOzet } from './lib/rehber.mjs'
import { jsonGom } from './lib/prerender-data.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DIST = resolve(__dirname, '../dist')
const SITE = 'https://www.unisense.com.tr'
const LOGO_URL = `${SITE}/logo.png`
// Tercih dönemi yılı — src/lib/donem.ts ile AYNI formül (build anında hesaplanır)
const TERCIH_YILI = (() => { const d = new Date(); return d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear() })()
const TITLE_RE = /<title>[\s\S]*?<\/title>/
const KEYWORDS_RE = /<meta name="keywords"[^>]*>/i
const GOOGLE_VERIFICATION = process.env.VITE_GOOGLE_SITE_VERIFICATION || ''

if (!existsSync(resolve(DIST, 'index.html'))) {
  console.log('[prerender] dist/index.html yok — build çalışmamış, atlanıyor')
  process.exit(0)
}
const template = readFileSync(resolve(DIST, 'index.html'), 'utf-8')

const FOLD = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' }
const slugify = (name) =>
  String(name || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c] || c)
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const esc = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const stripMd = rehberOzet

function trTitleCase(raw, shortKibris = false) {
  const s = String(raw || '').trim()
  if (!s) return ''
  const low = s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
  if (low === 'kıbrıs' || low === 'kibris') return shortKibris ? 'Kıbrıs' : 'Kıbrıs (KKTC)'
  return low.split(/\s+/).map((w) => {
    if (!w) return ''
    const f = w[0]
    return (f === 'i' ? 'İ' : f === 'ı' ? 'I' : f.toUpperCase()) + w.slice(1)
  }).join(' ')
}

function faqBreadcrumbJsonLd({ hubName, hubPath, pageName, pagePath, faqs }) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: hubName, item: SITE + hubPath },
          { '@type': 'ListItem', position: 3, name: pageName, item: SITE + pagePath },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
    ],
  }
}

function contentToHtml(name, content) {
  let html = `<article><h1>${esc(name)}</h1>`
  html += rehberHtml(content, esc)
  html += `<nav aria-label="İlgili araçlar"><a href="/bolum">Tüm Üniversite Bölümleri</a> · <a href="/oneriler">YKS Tercih Robotu</a> · <a href="/hesap">TYT-AYT Puan Hesaplama</a></nav></article>`
  return html
}

const NAV_LINKS_HTML = `<nav aria-label="UniSense Araçları"><ul>`
  + `<li><a href="/oneriler">YKS, DGS ve KPSS Tercih Robotu ${TERCIH_YILI}</a></li>`
  + `<li><a href="/hesap">TYT, AYT, OBP, DGS, KPSS ve LGS Puan Hesaplama</a></li>`
  + `<li><a href="/bolum">Üniversite Bölümleri ve Taban Puanları Rehberi</a></li>`
  + `<li><a href="/universiteler">81 İlde Üniversiteler ve Taban Puanları</a></li>`
  + `<li><a href="/bolum-karsilastir">Bölüm vs Bölüm Karşılaştırma Rehberi</a></li>`
  + `<li><a href="/arama">Yapay Zekâ Taban Puan ve Başarı Sıralaması Sorgulama</a></li>`
  + `<li><a href="/lgs">LGS Lise Tercih Robotu ve Yüzdelik Dilimleri</a></li>`
  + `<li><a href="/tus">TUS ve DUS Uzmanlık Taban Puanları Robotu</a></li>`
  + `<li><a href="/pusula">Meslek Seçimi ve Üniversite Bölümü Testi</a></li>`
  + `<li><a href="/karsilastir">Üniversite ve Bölüm Karşılaştırma</a></li>`
  + `<li><a href="/konular">TYT-AYT Konu Dağılımı ve Konu Takip Çizelgesi</a></li>`
  + `<li><a href="/deneme">YKS Deneme Takip ve Net Analizi</a></li>`
  + `<li><a href="/ozetler">TYT-AYT Matematik, Fizik, Kimya Formül Özetleri</a></li>`
  + `<li><a href="/takvim">${TERCIH_YILI} ÖSYM Sınav Takvimi ve YKS Geri Sayım</a></li>`
  + `<li><a href="/kariyer">Kamu Personel Alımı ve Kariyer Kapısı İş İlanları</a></li>`
  + `</ul></nav>`

function staticContentHtml({ h1, description, bullets = [], mailto = '' }) {
  const listHtml = bullets.length
    ? `<ul>${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
    : ''
  const mailHtml = mailto
    ? `<p>Giriş yapamıyorsan <a href="mailto:${esc(mailto)}?subject=Hesap%20Silme%20Talebi">${esc(mailto)}</a> adresine yazabilirsin.</p>`
    : ''
  return `<main><h1>${esc(h1)}</h1><p>${esc(description)}</p>${listHtml}${mailHtml}${NAV_LINKS_HTML}</main>`
}

function homepageJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        name: 'UniSense',
        url: SITE,
        logo: LOGO_URL,
        sameAs: ['https://github.com/brokyewing/UniSense'],
        contactPoint: [{
          '@type': 'ContactPoint',
          contactType: 'customer support',
          url: `${SITE}/gizlilik`,
          availableLanguage: ['Turkish'],
        }],
      },
      {
        '@type': 'WebSite',
        name: 'UniSense',
        url: SITE,
        inLanguage: 'tr-TR',
        potentialAction: {
          '@type': 'SearchAction',
          target: `${SITE}/arama?q={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
    ],
  }
}

function toolJsonLd({ name, description, path }) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        name,
        description,
        url: SITE + path,
        inLanguage: 'tr-TR',
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'TRY' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name, item: SITE + path },
        ],
      },
    ],
  }
}

function bolumJsonLd({ name, count, summary, path }) {
  const cleanSummary = stripMd(summary).slice(0, 320) || `${name} bölümü dersleri, çalışma alanları ve kariyer olanakları.`
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: SITE + '/' },
          { '@type': 'ListItem', position: 2, name: 'Bölüm Rehberi', item: SITE + '/bolum' },
          { '@type': 'ListItem', position: 3, name, item: SITE + path },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `${name} taban puanları ve başarı sıralaması ${TERCIH_YILI} nedir?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `Türkiye genelinde ${name} eğitimi veren ${count} üniversite programının güncel YÖK Atlas ve ÖSYM taban puanlarını, başarı sıralamalarını ve kontenjanlarını UniSense üzerinde devlet/vakıf ve şehir filtresiyle karşılaştırabilirsiniz.`,
            },
          },
          {
            '@type': 'Question',
            name: `${name} mezunları ne iş yapar ve nerede çalışır?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: cleanSummary,
            },
          },
        ],
      },
    ],
  }
}

function pageHtml({ title, description, path, contentHtml = '', noindex = false, jsonLd = null, keywords = '', embed = '' }) {
  const url = SITE + path
  const headParts = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(description)}" />`,
    `<meta name="twitter:image" content="${LOGO_URL}" />`,
    `<meta name="robots" content="${noindex ? 'noindex, nofollow' : 'index, follow'}" />`,
  ]
  if (GOOGLE_VERIFICATION) {
    headParts.push(`<meta name="google-site-verification" content="${esc(GOOGLE_VERIFICATION)}" />`)
  }
  if (jsonLd) {
    const safeJson = JSON.stringify(jsonLd).replace(/</g, '\\u003c')
    headParts.push(`<script type="application/ld+json">${safeJson}</script>`)
  }
  if (!TITLE_RE.test(template)) {
    console.error('[prerender] HATA: dist/index.html içinde <title> bulunamadı — meta enjekte edilemiyor')
    process.exit(1)
  }
  let html = template.replace(TITLE_RE, headParts.join('\n    '))
  if (keywords && KEYWORDS_RE.test(html)) {
    html = html.replace(KEYWORDS_RE, `<meta name="keywords" content="${esc(keywords)}" />`)
  }
  if (contentHtml) {
    // `embed` (gömülü JSON) #root'un DIŞINDA kalır: React kökü değiştirince silinmez.
    html = html.replace('<div id="root"></div>', `<div id="root">${contentHtml}</div>${embed}`)
  }
  return html
}

function writePage(routePath, html) {
  const dir = routePath === '/' ? DIST : resolve(DIST, '.' + routePath)
  mkdirSync(dir, { recursive: true })
  writeFileSync(resolve(dir, 'index.html'), html, 'utf-8')
}

// --- Statik araç rotaları (App ROUTE_SEO ile birebir eşleşir; 50-60 krk title, 125-158 krk description) ---
const STATIC_ROUTES = {
  '/': {
    title: `YKS, LGS, DGS, KPSS Tercih Robotu ${TERCIH_YILI} & Puanlar | UniSense`,
    description: 'Üniversite ve lise taban puanları, başarı sıralamaları, TYT-AYT net ve OBP hesaplama, KPSS, DGS, TUS tercih robotu — YÖK Atlas/ÖSYM verisiyle ücretsiz.',
    h1: `${TERCIH_YILI} YKS, LGS, DGS, KPSS ve TUS Tercih Robotu`,
    bullets: [
      '4 yıllık lisans ve 2 yıllık önlisans üniversite taban puanları ve başarı sıralamaları',
      'TYT, AYT, YDT net ve OBP (okul başarı puanı) hesaplama + YKS sıralama tahmini',
      'LGS yüzdelik dilim lise robotu, DGS dikey geçiş bölümleri, KPSS atama kadroları ve TUS/DUS taban puanları',
    ],
    isHome: true,
  },
  '/arama': {
    title: 'YÖK Atlas Taban Puan & Sıralama Sorgula (AI) | UniSense',
    description: 'Üniversite taban puanları, başarı sıralamaları, kontenjanlar ve KPSS nitelik kodlarını doğal dilde sor; ÖSYM kodlu ve kaynaklı yanıtı anında al.',
    h1: 'Yapay Zekâ ile Taban Puan ve Başarı Sıralaması Sorgula',
    bullets: ['9 haneli ÖSYM program kodlarıyla doğrulanmış bölüm verileri', 'Devlet ve vakıf üniversitesi burslu/ücretli sıralama karşılaştırmaları'],
  },
  '/oneriler': {
    title: `YKS, DGS ve KPSS Tercih Robotu ${TERCIH_YILI} — Sıralama | UniSense`,
    description: 'Sıralamana ve puanına göre güvenli, hedef ve riskli üniversite bölümlerini, DGS geçiş programlarını ve KPSS atama kadrolarını ücretsiz listele.',
    h1: `${TERCIH_YILI} YKS, DGS ve KPSS Tercih Robotu`,
    bullets: ['Başarı sıralamasına göre güvenli, hedef ve riskli tercih analizi', '2 yıllıktan 4 yıllığa DGS geçiş bölümleri ve KPSS merkezi atama taban puanları'],
  },
  '/hesap': {
    title: 'TYT AYT Puan, Net, OBP ve Sıralama Hesaplama | UniSense',
    description: 'TYT, AYT, YDT net ve OBP (diploma notu) hesaplama ile YKS başarı sıralamanı gör; DGS, KPSS, LGS, ALES ve AGS puanlarını tek ekranda ücretsiz hesapla.',
    h1: 'YKS (TYT-AYT), OBP, DGS, KPSS, LGS ve ALES Puan Hesaplama',
    bullets: ['4 yanlış 1 doğruyu götürür kuralıyla anlık net ve yerleştirme puanı hesabı', 'Diploma notundan OBP hesaplama ve geçmiş yıl verileriyle tahmini başarı sıralaması'],
  },
  '/pusula': {
    title: 'Meslek Seçimi Testi & Hangi Bölümü Seçmeliyim | UniSense',
    description: 'Ne okuyacağına karar veremiyor musun? İlgi alanlarına göre yapay zekâ destekli üniversite bölümü ve meslek seçimi testiyle sana en uygun alanları bul.',
    h1: 'İlgi Pusulası — Üniversite Bölümü ve Meslek Seçimi Testi',
    bullets: ['İlgi alanların ve çalışma tarzına göre en uygun lisans bölümleri'],
  },
  '/karsilastir': {
    title: 'Üniversite ve Bölüm Karşılaştırma — Taban Puan | UniSense',
    description: '2 ila 5 üniversite programını yan yana karşılaştır: taban puanı, 3 yıllık başarı sıralaması trendi, kontenjan, burs/ücret, akreditasyon ve istihdam.',
    h1: 'Üniversite Programlarını Yan Yana Karşılaştır',
    bullets: ['Taban puan, başarı sırası trendi, kontenjan, burs ve mezun istihdam karşılaştırması'],
  },
  '/bolum': {
    title: 'Üniversite Bölümleri ve Taban Puanları Rehberi | UniSense',
    description: '600+ lisans ve önlisans üniversite bölümü ne iş yapar, hangi dersleri okur, mezunları nerede çalışır? Bölüm tanıtımları ve güncel taban puanları.',
    h1: 'Üniversite Bölümleri Tanıtım ve Taban Puanları Rehberi',
    bullets: ['4 yıllık fakülte ve 2 yıllık meslek yüksekokulu bölümlerinin dersleri ve iş olanakları'],
  },
  '/universiteler': {
    title: `81 İlde Üniversiteler ve Taban Puanları ${TERCIH_YILI} | UniSense`,
    description: "Türkiye'deki 81 il ve KKTC üniversiteleri: şehir şehir devlet ve vakıf üniversite sayıları, program rehberi ve YKS taban puanları.",
    h1: `81 İlde Üniversiteler ve YKS Taban Puanları`,
    bullets: ['İstanbul, Ankara, İzmir ve 81 ilde devlet/vakıf üniversiteleri', 'Şehir bazında en yüksek taban puanlı bölümler ve kontenjanlar'],
  },
  '/bolum-karsilastir': {
    title: `Bölüm Karşılaştırma ${TERCIH_YILI} — Hangisini Seçmeli? | UniSense`,
    description: 'En çok kararsız kalınan üniversite bölümlerini yan yana karşılaştır: Bilgisayar mı Yazılım mı, Tıp mı Diş Hekimliği mi, Hukuk mu Psikoloji mi?',
    h1: 'Üniversite Bölümü Karşılaştırma Rehberi',
    bullets: ['Taban sıralama, kontenjan, devlet/vakıf programı ve kariyer alanlarını yan yana kıyaslayın'],
  },
  '/konular': {
    title: 'TYT AYT Konu Dağılımı & YKS Konu Takip Çizelgesi | UniSense',
    description: `${TERCIH_YILI} TYT, AYT, KPSS, DGS ve LGS güncel müfredat konu listesi. Ders ders konuları işaretle, eksiklerini gör ve online konu takip çizelgesiyle hazırlan.`,
    h1: `${TERCIH_YILI} YKS (TYT-AYT), KPSS, DGS ve LGS Konu Takip Çizelgesi`,
    bullets: ['Türkçe, Matematik, Geometri, Fizik, Kimya, Biyoloji, Tarih ve Coğrafya güncel konu listeleri'],
  },
  '/deneme': {
    title: 'YKS Deneme Takip, TYT AYT Net Analizi ve Grafik | UniSense',
    description: 'TYT, AYT, KPSS, DGS ve LGS deneme netlerini ve çözdüğün soruları kaydet; net gelişim grafiği ve AI Koç analiziyle eksik konularını ücretsiz takip et.',
    h1: 'Deneme Takip ve Çözülen Soru Net Analizi',
    bullets: ['Ders bazlı net grafiği, zayıf ders tespiti ve konu bazlı soru doğruluk takibi'],
  },
  '/ozetler': {
    title: 'TYT AYT Matematik, Fizik, Kimya Formül Özetleri | UniSense',
    description: 'YKS (TYT-AYT), LGS ve KPSS matematik, geometri, fizik ve kimya formülleri ile pratik konu özetleri tek yerde. Aranabilir ve ücretsiz ders notları.',
    h1: 'TYT-AYT Formül ve Konu Özetleri',
    bullets: ['Sınavda en çok çıkan matematik, geometri, fizik ve kimya formül kartları'],
  },
  '/takvim': {
    title: `${TERCIH_YILI} ÖSYM Sınav Takvimi & YKS Geri Sayım Sayacı | UniSense`,
    description: `${TERCIH_YILI} YKS, LGS, DGS, KPSS, ALES, TUS, DUS ve AGS başvuru, sınav, sonuç ve tercih tarihleri. Sınava kaç gün kaldığını canlı geri sayım sayacıyla takip et.`,
    h1: `${TERCIH_YILI} ÖSYM ve MEB Sınav Takvimi — Geri Sayım`,
    bullets: ['YKS, LGS, KPSS, DGS, ALES, TUS ve DUS sınav, başvuru ve sonuç açıklama günleri'],
  },
  '/lgs': {
    title: `LGS Tercih Robotu ${TERCIH_YILI} — Lise Taban Puanları & Yüzdelik`,
    description: 'LGS yüzdelik dilimini gir; 81 il ve ilçedeki Fen, Anadolu, Sosyal Bilimler ve İmam Hatip liselerinin taban puanlarını ve yüzdelik dilimlerini listele.',
    h1: `LGS Tercih Robotu ${TERCIH_YILI} — Lise Taban Puanları ve Yüzdelik Dilimleri`,
    bullets: ['81 il ve ilçe bazında Fen, Anadolu, Sosyal Bilimler, Mesleki ve İmam Hatip liseleri yüzdelik filtreleme'],
  },
  '/tus': {
    title: `TUS ve DUS Tercih Robotu ${TERCIH_YILI} — Uzmanlık Taban Puanları`,
    description: 'TUS ve DUS puanına göre tıp ve diş hekimliği uzmanlık dallarının ÖSYM en küçük taban puanlarını, kontenjanlarını ve kurumlarını güvenli/hedef olarak gör.',
    h1: `TUS ve DUS Tercih Robotu ${TERCIH_YILI} — Uzmanlık Taban Puanları`,
    bullets: ['Üniversite ve eğitim araştırma hastaneleri uzmanlık kontenjan ve taban puanları'],
  },
  '/kariyer': {
    title: 'Kamu Personel Alımı, Kariyer Kapısı & İş İlanları | UniSense',
    description: 'Günlük güncellenen Resmî Gazete kamu personel alımı, Kariyer Kapısı, BİK, savunma sanayii, KPSS şartlı/şartsız memur ve özel sektör iş/staj ilanları.',
    h1: 'Güncel Kamu Personel Alımı, Kariyer Kapısı ve Özel Sektör İş İlanları',
    bullets: ['Resmî Gazete, Kariyer Kapısı, BİK, Savunma Sanayii ve özel sektör yeni mezun/staj ilan sinyalleri'],
  },
  '/gizlilik': {
    title: 'Gizlilik Politikası ve KVKK Aydınlatma Metni | UniSense',
    description: 'UniSense kullanıcı verilerinin korunması, çerez/yerel depolama kullanımı, hesap silme hakları ve 6698 sayılı KVKK kapsamındaki aydınlatma metni.',
    h1: 'Gizlilik Politikası ve KVKK Aydınlatma Metni',
    bullets: [],
  },
  '/kullanim-kosullari': {
    title: 'Kullanım Koşulları ve Yasal Uyarı | UniSense',
    description: 'UniSense kullanım koşulları, ÖSYM, YÖK Atlas ve MEB resmi veri uyarısı, yapay zekâ ve puan hesaplama sorumluluk sınırı.',
    h1: 'Kullanım Koşulları ve Yasal Uyarı',
    bullets: [],
  },
  '/hesap-silme': {
    title: 'Hesap Silme — Hesabını ve Verilerini Sil | UniSense',
    description: 'UniSense hesabını ve verilerini nasıl sileceğini öğren: profil, tercih listeleri, notlar ve sohbetler anında silinir. Giriş yap ya da e-postayla talep et.',
    h1: 'Hesabını ve Verilerini Sil',
    bullets: [
      'Hesap nasıl silinir: Profil → Hesap → Hesabımı Sil',
      'Silinenler: profil, tercih listeleri, çalışma kayıtları, notlar, yapay zekâ sohbetleri, sıralama kaydı ve giriş hesabı',
      'Silme anında yapılır; güvenlik ve hata kayıtları sınırlı süre saklanır, ayrıntılar Gizlilik Politikası\'nda',
      'Giriş yapamıyorsan iletisim@unisense.com.tr adresine yazarak silme talebi gönderebilirsin',
    ],
    mailto: 'iletisim@unisense.com.tr',
  },
}

const sitemapUrls = []
// lastmod: yalnız veri dosyasının kendi `guncelleme` tarihi ve yalnız TAM tarihse (YYYY-MM-DD).
// sitemaps.org XSD'si (tLastmod = xsd:date | xsd:dateTime) ay hassasiyetini (YYYY-MM) kabul etmez;
// gün uydurulmaz. Güvenilir tam tarihi olmayan URL'e <lastmod> yazılmaz — build günü sinyali bozar.
const DATA_DIR = resolve(__dirname, '../../backend/data/processed')
function dataLastmod(file) {
  try {
    const g = JSON.parse(readFileSync(resolve(DATA_DIR, file), 'utf-8')).guncelleme
    return /^\d{4}-\d{2}-\d{2}$/.test(g) ? g : undefined
  } catch { return undefined }
}
const LGS_LASTMOD = dataLastmod('lgs_liseler.json')
const TAKVIM_LASTMOD = dataLastmod('exam_calendar.json')

for (const [path, meta] of Object.entries(STATIC_ROUTES)) {
  const jsonLd = meta.isHome
    ? homepageJsonLd()
    : (path === '/gizlilik' || path === '/kullanim-kosullari' || path === '/hesap-silme')
      ? null
      : toolJsonLd({ name: meta.h1, description: meta.description, path })
  writePage(path, pageHtml({
    title: meta.title,
    description: meta.description,
    path,
    contentHtml: staticContentHtml(meta),
    jsonLd,
  }))
  sitemapUrls.push({
    loc: SITE + path,
    priority: path === '/' ? '1.0' : (path === '/gizlilik' || path === '/kullanim-kosullari' || path === '/hesap-silme') ? '0.4' : '0.8',
    changefreq: 'weekly',
    lastmod: path === '/lgs' ? LGS_LASTMOD : path === '/takvim' ? TAKVIM_LASTMOD : undefined,
  })
}

// --- Kişisel noindex rotaları (sitemap'e eklenmez; doğrudan HTML'de noindex döner) ---
const NOINDEX_ROUTES = {
  '/planim': { title: 'Planım — AI Çalışma Planlayıcısı | UniSense', description: 'Haftalık çalışma planını kur, günlük görevlerini takip et.' },
  '/notlar': { title: 'Notlarım | UniSense', description: 'Kişisel çalışma notların ve yapılacaklar listen.' },
  '/pano': { title: 'Çalışma Panom | UniSense', description: 'Pomodoro sayacı, çalışma istatistiklerin ve rozetlerin.' },
  '/tercih': { title: 'Tercih Listem | UniSense', description: 'Kişisel tercih listen.' },
  '/profil': { title: 'Sınav Profilim | UniSense', description: 'Kişisel sınav profili ve hedeflerin.' },
  '/siralama': { title: 'Sıralama | UniSense', description: 'Çalışma sıralaması.' },
  '/giris': { title: 'Giriş | UniSense', description: 'UniSense hesabına giriş yap.' },
}

for (const [path, meta] of Object.entries(NOINDEX_ROUTES)) {
  writePage(path, pageHtml({ ...meta, path, noindex: true }))
}

// --- Bölüm içerik sayfaları (dept_guides.json) ---
let guideCount = 0
try {
  const guidesPath = resolve(__dirname, '../../backend/data/processed/dept_guides.json')
  const guides = JSON.parse(readFileSync(guidesPath, 'utf-8'))
  for (const g of guides) {
    const slug = slugify(g.name)
    const path = `/bolum/${slug}`
    const title = bolumTitle(g.name, TERCIH_YILI)
    const desc = clampDesc(`${g.name} ${TERCIH_YILI} taban puanları, başarı sıralamaları ve kontenjanları (${g.program_count} program). Bölüm dersleri, ne iş yapar ve mezun çalışma alanları.`)
    writePage(path, pageHtml({
      title,
      description: desc,
      path,
      contentHtml: contentToHtml(g.name, g.content),
      jsonLd: bolumJsonLd({ name: g.name, count: g.program_count, summary: g.content, path }),
    }))
    sitemapUrls.push({ loc: SITE + path, priority: '0.7', changefreq: 'monthly' })
    guideCount++
  }
} catch (e) {
  console.log(`[prerender] bölüm verisi okunamadı (${e.message}) — sadece statik rotalar prerender edildi`)
}

// --- Formül/özet kartları (/ozet/:slug) ---
let ozetCount = 0
try {
  const ozetPath = resolve(__dirname, '../../backend/data/processed/ozet_kartlar.json')
  const ozet = JSON.parse(readFileSync(ozetPath, 'utf-8'))
  const baslikBySlug = new Map((ozet.kartlar || []).map((x) => [x.slug, x.baslik]))
  for (const k of (ozet.kartlar || [])) {
    const path = `/ozet/${k.slug}`
    const maddeler = (k.maddeler || []).map((m) => `<li>${esc(m)}</li>`).join('')
    // Yeni alanlar isteğe bağlıdır: alan yoksa bölüm hiç çıkmaz (istemci OzetDetay ile aynı sıra).
    const aciklama = (k.aciklama || []).length
      ? `<h2>Konu anlatımı</h2>${k.aciklama.map((p) => `<p>${esc(p)}</p>`).join('')}` : ''
    const ornekler = (k.ornekler || []).length
      ? `<h2>Çözümlü örnekler</h2>${k.ornekler.map((o, i) =>
        `<h3>Örnek ${i + 1}</h3><p>${esc(o.soru)}</p><ol>${(o.cozum || []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p><strong>Cevap:</strong> ${esc(o.cevap)}</p>`).join('')}` : ''
    const hatalar = (k.sik_hatalar || []).length
      ? `<h2>Sık yapılan hatalar</h2><ul>${k.sik_hatalar.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''
    const ilgili = (k.ilgili || []).length
      ? `<h2>İlgili özetler</h2><ul>${k.ilgili.map((s) => `<li><a href="/ozet/${esc(s)}">${esc(baslikBySlug.get(s) || s)}</a></li>`).join('')}</ul>` : ''
    const contentHtml =
      `<article><h1>${esc(k.baslik)}</h1><p>${esc(k.ders)} · ${esc(k.seviye)}</p>`
      + `<p>${esc(k.ozet)}</p><ul>${maddeler}</ul>`
      + aciklama + ornekler + hatalar + ilgili
      + `<nav aria-label="İlgili sayfalar"><a href="/ozetler">Tüm Formül Özetleri</a> · <a href="/konular">YKS Konu Takibi</a></nav></article>`
    const title = ozetTitle(k.baslik, k.ders)
    const desc = clampDesc(`${k.ozet} ${k.ders} (${k.konu}) temel formülleri, kuralları ve sınav ipuçları — YKS, LGS ve KPSS için ücretsiz konu özeti.`)
    const jsonLd = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'BreadcrumbList',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Ana Sayfa', item: SITE + '/' },
            { '@type': 'ListItem', position: 2, name: 'Formül Özetleri', item: SITE + '/ozetler' },
            { '@type': 'ListItem', position: 3, name: k.baslik, item: SITE + path },
          ],
        },
        {
          '@type': 'LearningResource',
          name: k.baslik,
          description: desc,
          url: SITE + path,
          inLanguage: 'tr-TR',
          educationalLevel: k.seviye || 'YKS',
          about: k.ders,
        },
      ],
    }
    writePage(path, pageHtml({ title, description: desc, path, contentHtml, jsonLd }))
    sitemapUrls.push({ loc: SITE + path, priority: '0.6', changefreq: 'monthly' })
    ozetCount++
  }
} catch (e) {
  console.log(`[prerender] özet verisi okunamadı (${e.message}) — atlanıyor`)
}

// --- 1. İl Bazlı LGS Sayfaları (/lgs/:ilSlug) ---
let lgsIlCount = 0
try {
  const lgsPath = resolve(__dirname, '../../backend/data/processed/lgs_liseler.json')
  const lgsData = JSON.parse(readFileSync(lgsPath, 'utf-8'))
  const bySlug = new Map()
  for (const x of (lgsData.liseler || [])) {
    if (!x.il) continue
    const s = slugify(x.il)
    if (!bySlug.has(s)) bySlug.set(s, { il: x.il, okullar: [] })
    bySlug.get(s).okullar.push(x)
  }
  const TUR_AD = { fen: 'Fen Lisesi', anadolu: 'Anadolu Lisesi', sosyal: 'Sosyal Bilimler', imam_hatip: 'İmam Hatip', meslek: 'Meslek Lisesi' }
  for (const [slug, group] of bySlug.entries()) {
    const okullar = group.okullar.slice().sort((a, b) => (a.yuzdelik ?? 999) - (b.yuzdelik ?? 999))
    const ilLabel = trTitleCase(group.il)
    const shortIl = trTitleCase(group.il, true)
    const minYuz = okullar.find((x) => x.yuzdelik != null && x.yuzdelik > 0)?.yuzdelik
    const path = `/lgs/${slug}`
    const title = lgsCityTitle(shortIl, TERCIH_YILI)
    const desc = clampDesc(`${ilLabel} ilindeki ${okullar.length} merkezi sınavlı lisenin LGS taban puanları, Türkiye geneli yüzdelik dilimleri ve ilçelere göre lise listesi.`)
    const listItems = okullar.slice(0, 12).map((o) =>
      `<li><strong>${esc(o.okul)}</strong> (${esc(trTitleCase(o.ilce || ''))} · ${esc(TUR_AD[o.tur] || 'Lise')}) — Yüzdelik: %${o.yuzdelik ?? '—'} · Taban Puan: ${o.taban_puan != null ? Number(o.taban_puan).toFixed(2) : '—'}</li>`
    ).join('')
    const h1 = `${ilLabel} Lise Taban Puanları ve LGS Yüzdelik Dilimleri`
    const contentHtml = `<main><h1>${esc(h1)}</h1><p>${esc(desc)} Referans veri yılı: ${esc(lgsData.yil || TERCIH_YILI)} (MEB verilerine dayalı referans göstergelerdir).</p><ul>${listItems}</ul><nav aria-label="İlgili sayfalar"><a href="/lgs">Tüm Türkiye LGS Robotu</a> · <a href="/universiteler/${slug}">${esc(ilLabel)} Üniversiteleri</a></nav></main>`
    const jsonLd = faqBreadcrumbJsonLd({
      hubName: 'LGS Tercih Robotu',
      hubPath: '/lgs',
      pageName: `${ilLabel} Liseleri`,
      pagePath: path,
      faqs: [
        {
          q: `${ilLabel} sınavlı liselere yerleşmek için kaç yüzdelik dilim gerekir?`,
          a: minYuz != null
            ? `${ilLabel} ilinde toplam ${okullar.length} merkezi sınavlı lise yer almaktadır; en yüksek tabanlı okul geçmiş yıl MEB verisine göre %${minYuz} Türkiye geneli yüzdelik dilimle almıştır (referans değerlerdir).`
            : `${ilLabel} ilindeki ${okullar.length} merkezi sınavlı lisenin geçmiş yıl taban yüzdeliklerini LGS robotunda listeleyebilirsiniz.`,
        },
        {
          q: `${ilLabel} LGS taban puanları nasıl filtrelenir?`,
          a: `UniSense ${ilLabel} LGS sayfasından ilçe ve okul türü (Fen, Anadolu, Sosyal Bilimler, İmam Hatip) seçerek tüm sınavla öğrenci alan liseleri karşılaştırabilirsiniz.`,
        },
      ],
    })
    writePage(path, pageHtml({ title, description: desc, path, contentHtml, jsonLd }))
    sitemapUrls.push({ loc: SITE + path, priority: '0.7', changefreq: 'monthly', lastmod: LGS_LASTMOD })
    lgsIlCount++
  }
} catch (e) {
  console.log(`[prerender] LGS il verisi okunamadı (${e.message}) — atlanıyor`)
}

// --- Üniversite & Bölüm O(N) İndeksleme (Üniversite Şehir + VS Sayfaları için) ---
let uniCityCount = 0
let vsCount = 0
try {
  const procDir = resolve(__dirname, '../../backend/data/processed')
  const unisRaw = JSON.parse(readFileSync(resolve(procDir, 'universities.json'), 'utf-8'))
  const rankingsRaw = JSON.parse(readFileSync(resolve(procDir, 'rankings.json'), 'utf-8'))
  const slimDept = resolve(procDir, 'departments_slim.json')
  const deptsRaw = JSON.parse(readFileSync(existsSync(slimDept) ? slimDept : resolve(procDir, 'departments.json'), 'utf-8'))
  const guidesRaw = JSON.parse(readFileSync(resolve(procDir, 'dept_guides.json'), 'utf-8'))

  const guideBySlug = new Map()
  for (const g of guidesRaw) guideBySlug.set(slugify(g.name), g)

  const uniLookup = new Map()
  const unisByCity = new Map()
  for (const u of unisRaw) {
    uniLookup.set(u.code, u)
    if (!u.city) continue
    const s = slugify(u.city)
    if (!unisByCity.has(s)) unisByCity.set(s, { city: u.city, unis: [] })
    unisByCity.get(s).unis.push(u)
  }

  const rankByCode = new Map()
  for (const r of rankingsRaw) {
    rankByCode.set(r.department_code, r)
  }
  // API ile aynı: ilk 500 sıralama kaydındaki en büyük yıl.
  const dataYili = Math.max(0, ...rankingsRaw.slice(0, 500).map((r) => r.year || 0)) || null

  const deptsByCity = new Map()
  const deptsByGroup = new Map()
  const seenCodes = new Set()
  for (const d of deptsRaw) {
    if (!d.code || seenCodes.has(d.code)) continue
    seenCodes.add(d.code)
    const u = uniLookup.get(d.university_code)
    const c = (d.city || u?.city || '').trim()
    if (c) {
      const cs = slugify(c)
      if (!deptsByCity.has(cs)) deptsByCity.set(cs, [])
      deptsByCity.get(cs).push(d)
    }
    if (d.group_name) {
      const gs = slugify(d.group_name)
      if (!deptsByGroup.has(gs)) deptsByGroup.set(gs, [])
      deptsByGroup.get(gs).push(d)
    }
  }

  // --- 2. İl Bazlı Üniversite Sayfaları (/universiteler/:ilSlug) ---
  for (const [slug, group] of unisByCity.entries()) {
    const cityLabel = trTitleCase(group.city)
    const shortCity = trTitleCase(group.city, true)
    const unis = group.unis.slice().sort((a, b) => (b.department_count || 0) - (a.department_count || 0))
    const devlet = unis.filter((u) => String(u.type || '').toUpperCase().startsWith('DEVLET')).length
    const vakif = unis.filter((u) => String(u.type || '').toUpperCase().includes('VAKIF')).length
    const cityDepts = deptsByCity.get(slug) || []
    const topProgs = cityDepts
      .map((d) => ({ d, r: rankByCode.get(d.code), u: uniLookup.get(d.university_code) }))
      .sort((a, b) => (b.r?.base_score ?? -1) - (a.r?.base_score ?? -1))
      .slice(0, 15)

    const path = `/universiteler/${slug}`
    const title = cityUniTitle(shortCity, TERCIH_YILI)
    const desc = clampDesc(`${cityLabel} ilindeki ${unis.length} üniversite (${devlet} devlet, ${vakif} vakıf) ve ${cityDepts.length} lisans/önlisans programının YÖK Atlas referans taban puanları.`)
    const uniLis = unis.map((u) => `<li><strong>${esc(u.name)}</strong> (${String(u.type || '').toUpperCase().startsWith('DEVLET') ? 'Devlet' : 'Vakıf'}) · ${u.department_count || 0} program</li>`).join('')
    const progLis = topProgs.map(({ d, r, u }) => `<li>${esc(d.group_name || d.name)} — ${esc(u?.name || '')} (Taban: ${r?.base_score != null ? Number(r.base_score).toFixed(2) : '—'})</li>`).join('')
    const h1 = `${cityLabel} Üniversiteleri ve YKS Taban Puanları`
    const contentHtml = `<main><h1>${esc(h1)}</h1><p>${esc(desc)}</p><h2>Üniversiteler</h2><ul>${uniLis}</ul>${progLis ? `<h2>Öne Çıkan Bölümler</h2><ul>${progLis}</ul>` : ''}<nav aria-label="İlgili sayfalar"><a href="/universiteler">Tüm Şehirler</a> · <a href="/oneriler">YKS Tercih Robotu</a>${slug !== 'kibris' ? ` · <a href="/lgs/${slug}">${esc(cityLabel)} LGS Liseleri</a>` : ''}</nav></main>`
    const jsonLd = faqBreadcrumbJsonLd({
      hubName: 'Üniversite Şehirleri',
      hubPath: '/universiteler',
      pageName: `${cityLabel} Üniversiteleri`,
      pagePath: path,
      faqs: [
        {
          q: `${cityLabel} ilinde kaç üniversite var?`,
          a: `${cityLabel} genelinde ${devlet} devlet ve ${vakif} vakıf olmak üzere toplam ${unis.length} üniversite ve ${cityDepts.length} program bulunmaktadır.`,
        },
        {
          q: `${cityLabel} üniversiteleri taban puanları nasıl karşılaştırılır?`,
          a: `UniSense üzerinden ${cityLabel} içindeki bölümlerin geçmiş yıl YÖK Atlas referans taban puanlarını, kontenjanlarını ve başarı sıralamalarını tek ekranda inceleyebilirsiniz.`,
        },
      ],
    })
    // İstemci başlangıç durumu: `/api/v1/universiteler/:il` yanıtıyla AYNI biçim (Universiteler.tsx bunu okur).
    const embedData = {
      slug,
      city: group.city,
      data_yili: dataYili,
      uni_count: unis.length,
      devlet_count: devlet,
      vakif_count: vakif,
      total_programs: cityDepts.length,
      universities: unis.map((u) => ({
        code: u.code || '', name: u.name || '', type: u.type || '', district: u.district || '',
        founded_year: u.founded_year ?? null, department_count: u.department_count || 0,
        accreditation: u.accreditation || '', website: u.website || null,
      })),
      top_programs: cityDepts
        .map((d) => ({ d, r: rankByCode.get(d.code), u: uniLookup.get(d.university_code) }))
        .sort((a, b) => (b.r?.base_score ?? -1) - (a.r?.base_score ?? -1))
        .slice(0, 40)
        .map(({ d, r, u }) => {
          const gname = d.group_name || d.name || ''
          return {
            department_code: d.code,
            department_name: gname,
            dept_slug: guideBySlug.has(slugify(gname)) ? slugify(gname) : null,
            university_name: u?.name || '',
            university_type: u?.type || '',
            score_type: d.score_type || '',
            base_score: r?.base_score ?? null,
            base_rank: r?.base_rank ?? null,
            quota: r?.quota ?? null,
            scholarship: d.scholarship || '',
          }
        }),
    }
    writePage(path, pageHtml({ title, description: desc, path, contentHtml, jsonLd, embed: jsonGom('prerender-uni', embedData) }))
    sitemapUrls.push({ loc: SITE + path, priority: '0.7', changefreq: 'monthly' })
    uniCityCount++
  }

  // --- 3. Küratörlü İkili Bölüm Karşılaştırma Sayfaları (/bolum-karsilastir/:vsSlug) ---
  const VS_PAIRS = [
    ['bilgisayar-muhendisligi', 'yazilim-muhendisligi'],
    ['bilgisayar-muhendisligi', 'yapay-zeka-muhendisligi'],
    ['bilgisayar-muhendisligi', 'endustri-muhendisligi'],
    ['yonetim-bilisim-sistemleri', 'bilgisayar-muhendisligi'],
    ['yazilim-muhendisligi', 'yapay-zeka-muhendisligi'],
    ['elektrik-elektronik-muhendisligi', 'bilgisayar-muhendisligi'],
    ['makine-muhendisligi', 'endustri-muhendisligi'],
    ['ucak-muhendisligi', 'havacilik-ve-uzay-muhendisligi'],
    ['tip', 'dis-hekimligi'],
    ['dis-hekimligi', 'eczacilik'],
    ['hemsirelik', 'ebelik'],
    ['beslenme-ve-diyetetik', 'fizyoterapi-ve-rehabilitasyon'],
    ['hukuk', 'psikoloji'],
    ['psikoloji', 'rehberlik-ve-psikolojik-danismanlik'],
    ['isletme', 'iktisat'],
    ['mimarlik', 'ic-mimarlik'],
    ['okul-oncesi-ogretmenligi', 'sinif-ogretmenligi'],
    ['bilgisayar-programciligi', 'web-tasarimi-ve-kodlama'],
    ['ilk-ve-acil-yardim', 'tibbi-goruntuleme-teknikleri'],
    ['gastronomi-ve-mutfak-sanatlari', 'ascilik'],
  ]
  const sideStats = (slug, guide) => {
    const progs = deptsByGroup.get(slug) || []
    let bestRank = null, quota = 0
    for (const d of progs) {
      const r = rankByCode.get(d.code)
      if (r?.base_rank != null && (bestRank === null || r.base_rank < bestRank)) bestRank = r.base_rank
      if (r?.quota) quota += Number(r.quota)
    }
    return { name: guide.name, count: guide.program_count || progs.length, bestRank, quota, summary: stripMd(guide.content).slice(0, 220) }
  }
  for (const [slugA, slugB] of VS_PAIRS) {
    const ga = guideBySlug.get(slugA)
    const gb = guideBySlug.get(slugB)
    if (!ga || !gb) continue
    const sa = sideStats(slugA, ga)
    const sb = sideStats(slugB, gb)
    const path = `/bolum-karsilastir/${slugA}-vs-${slugB}`
    const soruVs = `${sa.name} ${miEki(sa.name)} ${sb.name} ${miEki(sb.name)}?`
    const title = vsTitle(sa.name, sb.name, TERCIH_YILI, soruVs)
    // Meta açıklama kısaltılır; sayfa gövdesindeki paragraf tam metni gösterir.
    const descFull = `${sa.name} (${sa.count} program) ve ${sb.name} (${sb.count} program) bölümlerinin taban sıralamaları, kontenjanları ve kariyer alanları karşılaştırması.`
    const desc = clampDesc(descFull)
    const h1 = `${sa.name} ${miEki(sa.name)} ${sb.name} ${miEki(sb.name)}?`
    const contentHtml = `<main><h1>${esc(h1)}</h1><p>${esc(descFull)}</p><ul><li><strong>${esc(sa.name)}:</strong> ${sa.count} program · En iyi taban sıra: ${sa.bestRank ?? '—'} · Toplam kontenjan: ${sa.quota}</li><li><strong>${esc(sb.name)}:</strong> ${sb.count} program · En iyi taban sıra: ${sb.bestRank ?? '—'} · Toplam kontenjan: ${sb.quota}</li></ul><p>${esc(sa.summary)}</p><p>${esc(sb.summary)}</p><nav aria-label="İlgili sayfalar"><a href="/bolum/${slugA}">${esc(sa.name)} Rehberi</a> · <a href="/bolum/${slugB}">${esc(sb.name)} Rehberi</a> · <a href="/bolum-karsilastir">Tüm Karşılaştırmalar</a></nav></main>`
    const jsonLd = faqBreadcrumbJsonLd({
      hubName: 'Bölüm Karşılaştırma',
      hubPath: '/bolum-karsilastir',
      pageName: `${sa.name} vs ${sb.name}`,
      pagePath: path,
      faqs: [
        {
          q: `${sa.name} ${miEki(sa.name)} yoksa ${sb.name} ${miEki(sb.name)} daha fazla kontenjana sahip?`,
          a: `${sa.name} Türkiye genelinde ${sa.count} programda toplam ${sa.quota} kontenjana sahipken, ${sb.name} ${sb.count} programda ${sb.quota} kontenjan açmaktadır (geçmiş yıl referans verisi).`,
        },
        {
          q: `${sa.name} ile ${sb.name} arasındaki taban sıralama farkı nedir?`,
          a: `Geçmiş yıl yerleşme verilerine göre ${sa.name} için en yüksek taban sıra ${sa.bestRank ?? '—'}, ${sb.name} için en yüksek taban sıra ise ${sb.bestRank ?? '—'} seviyesindedir.`,
        },
      ],
    })
    writePage(path, pageHtml({ title, description: desc, path, contentHtml, jsonLd }))
    sitemapUrls.push({ loc: SITE + path, priority: '0.7', changefreq: 'monthly' })
    vsCount++
  }
} catch (e) {
  console.log(`[prerender] üniversite/vs verisi okunamadı (${e.message}) — atlanıyor`)
}

// --- Sitemap ---
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  sitemapUrls.map((u) => `  <url><loc>${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}<changefreq>${u.changefreq}</changefreq><priority>${u.priority}</priority></url>`).join('\n') +
  `\n</urlset>\n`

writeFileSync(resolve(DIST, 'sitemap.xml'), sitemap, 'utf-8')
console.log(`[prerender] ✓ ${Object.keys(STATIC_ROUTES).length} statik rota + ${guideCount} bölüm + ${ozetCount} özet + ${lgsIlCount} LGS il + ${uniCityCount} üni il + ${vsCount} karşılaştırma + sitemap (${sitemapUrls.length} URL)`)
