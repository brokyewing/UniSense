/**
 * Sayfa başlığı (<title>) ve meta açıklama üretimi — TEK KAYNAK.
 * Yan etkisiz saf ESM: hem Node prerender betiği (scripts/prerender.mjs) hem de
 * Vite istemcisi (src/lib/seoTitle.ts yeniden dışa aktarır) bunu içe aktarır.
 * Dosya okuma/yazma, ortam erişimi YOK; buraya eklenmemeli.
 */

export const SEO_TITLE_MAX = 60
export const SEO_DESC_MAX = 155
const BRAND_SUFFIX = ' | UniSense'
// Kesmeden sonra sondaki ayraç/noktalama ve boşluk temizlenir.
const TRAILING_RE = /[\s|—–\-&(,]+$/
// Bu kelimelerle biten kesik başlık okunmaz; sona geldiğinde atılır.
const DANGLING_WORDS = new Set(['Taban', 've', 'vs', 'ile'])

/** Sondaki ayraçları ve asılı kelimeleri (tekrarlı) atar. */
function trimDangling(s) {
  let out = s.replace(TRAILING_RE, '')
  for (;;) {
    const m = out.match(/^(.*)\s+(\S+)$/)
    if (!m || !DANGLING_WORDS.has(m[2])) break
    out = m[1].replace(TRAILING_RE, '')
  }
  return out
}

/** `text` içinde, `max` karakteri aşmayan en uzun tam kelime dizisi (asılı kelime/ayraçsız). */
export function cutAtWord(text, max = SEO_TITLE_MAX) {
  let out = ''
  for (const w of String(text).trim().split(/\s+/)) {
    const next = out ? `${out} ${w}` : w
    if (next.length > max) break
    out = next
  }
  if (!out) out = String(text).trim().slice(0, max)
  return trimDangling(out)
}

/**
 * İlk `max` karakteri aşmayan adayı döndürür. Hiçbiri sığmazsa SON adaydan
 * (marka eki çıkarılmış hâli) kelime sınırında kesilmiş başlık üretir.
 */
export function fitTitle(candidates, max = SEO_TITLE_MAX) {
  for (const c of candidates) {
    if (c && c.length <= max) return c
  }
  const last = String(candidates[candidates.length - 1] || '').replace(/ \| UniSense$/, '')
  return cutAtWord(last, max)
}

/** Meta açıklamayı `max` karaktere (varsayılan 155) kelime sınırında kısaltır. */
export function clampDesc(s, max = SEO_DESC_MAX) {
  const str = String(s ?? '')
  return str.length <= max ? str : str.slice(0, max - 1).replace(/\s+\S*$/, '') + '…'
}

/** "mı / mi / mu / mü" eki (son ünlüye göre). */
export function miEki(word) {
  const low = String(word || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
  const v = low.match(/[aeıioöuü]/g)
  const last = v?.[v.length - 1]
  if (last === 'a' || last === 'ı') return 'mı'
  if (last === 'o' || last === 'u') return 'mu'
  if (last === 'ö' || last === 'ü') return 'mü'
  return 'mi'
}

/**
 * Bölüm: yıl markadan önce korunur (yıllı markasız aday, yılsız markalı adaydan önce).
 * Son basamak (`name`) sığmazsa fitTitle onu kelime sınırında keser.
 */
export function bolumTitle(name, yil) {
  return fitTitle([
    `${name} Taban Puanları ve Sıralaması ${yil}${BRAND_SUFFIX}`,
    `${name} Taban Puanları ${yil}${BRAND_SUFFIX}`,
    `${name} Taban Puanları ${yil}`,
    // "Taban Puanları" (H1 ile aynı ana anahtar kelime) yıldan önce gelir.
    `${name} Taban Puanları`,
    `${name} Puanları ${yil}`,
    `${name} ${yil}`,
    name,
  ])
}

/** Formül özeti kartı. */
export function ozetTitle(baslik, ders) {
  return fitTitle([
    `${baslik} — ${ders} Formül Özeti${BRAND_SUFFIX}`,
    `${baslik} — Formül Özeti${BRAND_SUFFIX}`,
    `${baslik} — Formül Özeti`,
    baslik,
  ])
}

/**
 * Bölüm karşılaştırma. `soru` = "A mı B mi?" biçimli soru hâli; ek (mı/mi/mu/mü)
 * çağıran tarafta hesaplanır. Yıllı aday, yılsız markalı adaydan önce gelir.
 */
export function vsTitle(a, b, yil, soru) {
  return fitTitle([
    `${soru} ${yil}${BRAND_SUFFIX}`,
    `${soru} ${yil}`,
    `${soru}${BRAND_SUFFIX}`,
    `${a} vs ${b} (${yil})${BRAND_SUFFIX}`,
    `${a} vs ${b} (${yil})`,
    `${a} vs ${b}${BRAND_SUFFIX}`,
    `${a} vs ${b}`,
  ])
}

/** Üniversite şehir sayfası. */
export function cityUniTitle(il, yil) {
  return fitTitle([
    `${il} Üniversiteleri ve Taban Puanları ${yil}${BRAND_SUFFIX}`,
    `${il} Üniversiteleri & Puanlar ${yil}${BRAND_SUFFIX}`,
    `${il} Üniversiteleri ${yil}${BRAND_SUFFIX}`,
    `${il} Üniversiteleri ve Taban Puanları ${yil}`,
    `${il} Üniversiteleri & Puanlar ${yil}`,
    `${il} Üniversiteleri ${yil}`,
    `${il} Üniversiteleri${BRAND_SUFFIX}`,
  ])
}

/** LGS il sayfası. */
export function lgsCityTitle(il, yil) {
  return fitTitle([
    `${il} Lise Taban Puanları & Yüzdelik ${yil}${BRAND_SUFFIX}`,
    `${il} Lise Taban Puanları ${yil}${BRAND_SUFFIX}`,
    `${il} LGS Liseleri ${yil}${BRAND_SUFFIX}`,
    `${il} Lise Taban Puanları & Yüzdelik ${yil}`,
    `${il} Lise Taban Puanları ${yil}`,
    `${il} Lise Puanları ${yil}`,
    `${il} Lise Puanları${BRAND_SUFFIX}`,
  ])
}
