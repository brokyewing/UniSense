/**
 * Sayfa `<title>` üretimi — saf fonksiyonlar.
 * scripts/prerender.mjs bu dosyadaki mantığın BİREBİR kopyasını taşır; buradaki
 * bir değişiklik orada da yapılmalı (aksi hâlde prerender ile istemci başlığı ayrışır).
 */

export const SEO_TITLE_MAX = 60
const BRAND_SUFFIX = ' | UniSense'
// Kesmeden sonra sondaki ayraç/noktalama ve boşluk temizlenir.
const TRAILING_RE = /[\s|—–\-&(,]+$/
// Bu kelimelerle biten kesik başlık okunmaz; sona geldiğinde atılır.
const DANGLING_WORDS = new Set(['Taban', 've', 'vs', 'ile'])

/** Sondaki ayraçları ve asılı kelimeleri (tekrarlı) atar. */
function trimDangling(s: string): string {
  let out = s.replace(TRAILING_RE, '')
  for (;;) {
    const m = out.match(/^(.*)\s+(\S+)$/)
    if (!m || !DANGLING_WORDS.has(m[2])) break
    out = m[1].replace(TRAILING_RE, '')
  }
  return out
}

/** `text` içinde, `max` karakteri aşmayan en uzun tam kelime dizisi (asılı kelime/ayraçsız). */
export function cutAtWord(text: string, max: number = SEO_TITLE_MAX): string {
  let out = ''
  for (const w of text.trim().split(/\s+/)) {
    const next = out ? `${out} ${w}` : w
    if (next.length > max) break
    out = next
  }
  if (!out) out = text.trim().slice(0, max)
  return trimDangling(out)
}

/**
 * İlk `max` karakteri aşmayan adayı döndürür. Hiçbiri sığmazsa SON adaydan
 * (marka eki çıkarılmış hâli) kelime sınırında kesilmiş başlık üretir.
 */
export function fitTitle(candidates: string[], max: number = SEO_TITLE_MAX): string {
  for (const c of candidates) {
    if (c && c.length <= max) return c
  }
  const last = (candidates[candidates.length - 1] || '').replace(/ \| UniSense$/, '')
  return cutAtWord(last, max)
}

/**
 * Bölüm: yıl markadan önce korunur. Son basamak (`name`) sığmazsa
 * fitTitle onu kelime sınırında keser.
 */
export function bolumTitle(name: string, yil: number): string {
  return fitTitle([
    `${name} Taban Puanları ve Sıralaması ${yil}${BRAND_SUFFIX}`,
    `${name} Taban Puanları ${yil}${BRAND_SUFFIX}`,
    `${name} Taban Puanları ${yil}`,
    `${name} Taban Puanları`,
    `${name} Puanları ${yil}`,
    name,
  ])
}

/** Formül özeti kartı. */
export function ozetTitle(baslik: string, ders: string): string {
  return fitTitle([
    `${baslik} — ${ders} Formül Özeti${BRAND_SUFFIX}`,
    `${baslik} — Formül Özeti${BRAND_SUFFIX}`,
    `${baslik} — Formül Özeti`,
    baslik,
  ])
}

/**
 * Bölüm karşılaştırma. `soru` = "A mı B mi?" biçimli soru hâli; ek (mı/mi/mu/mü)
 * çağıran tarafta hesaplanır.
 */
export function vsTitle(a: string, b: string, yil: number, soru: string): string {
  return fitTitle([
    `${soru} ${yil}${BRAND_SUFFIX}`,
    `${soru}${BRAND_SUFFIX}`,
    `${a} vs ${b} (${yil})${BRAND_SUFFIX}`,
    `${a} vs ${b}${BRAND_SUFFIX}`,
    `${a} vs ${b}`,
  ])
}

/** Üniversite şehir sayfası. */
export function cityUniTitle(il: string, yil: number): string {
  return fitTitle([
    `${il} Üniversiteleri ve Taban Puanları ${yil}${BRAND_SUFFIX}`,
    `${il} Üniversiteleri & Puanlar ${yil}${BRAND_SUFFIX}`,
    `${il} Üniversiteleri ${yil}${BRAND_SUFFIX}`,
    `${il} Üniversiteleri${BRAND_SUFFIX}`,
    `${il} Üniversiteleri ${yil}`,
  ])
}

/** LGS il sayfası. */
export function lgsCityTitle(il: string, yil: number): string {
  return fitTitle([
    `${il} Lise Taban Puanları & Yüzdelik ${yil}${BRAND_SUFFIX}`,
    `${il} Lise Taban Puanları ${yil}${BRAND_SUFFIX}`,
    `${il} LGS Liseleri ${yil}${BRAND_SUFFIX}`,
    `${il} Lise Puanları${BRAND_SUFFIX}`,
    `${il} Lise Puanları ${yil}`,
  ])
}
