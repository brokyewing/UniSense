/**
 * Bölüm rehberi (dept_guides.json içeriği) biçim kararları - TEK KAYNAK.
 * Prerender (scripts/prerender.mjs) ve React (src/pages/BolumDetay.tsx) aynı satır sınıflaması
 * ve aynı satır içi ayrıştırmayı kullanır; böylece statik HTML ile istemci çıktısı ayrışmaz.
 * Yan etkisiz saf ESM; dosya/ortam erişimi YOK.
 */

/**
 * Satırı sınıflar. `metin` satır içi işaretleri henüz çözülmemiş, kırpılmış satırdır
 * (madde için işaret atılmış hali).
 * - bos: boş satır (liste/paragraf ayracı)
 * - hr: yalnız tire ya da yalnız yıldızdan oluşan, en az 3 karakterlik satır
 * - madde: `* ` / `- ` ile başlayan satır (işaretten sonra boşluk şart; `**Başlık:**` madde değildir)
 * - baslik: Markdown başlığı (`#`…`######`, kapanış diyezleri atılır) ya da emoji/kısa önek + `**Başlık:**` satırı.
 *   Sayfada zaten bir H1 var; rehber H1 üretmez: TÜM başlıklar `<h2>` olur (başlık sırası bozulmaz).
 * - p: diğer
 */
export function satirTipi(raw) {
  const line = String(raw ?? '').trim()
  if (!line) return { tip: 'bos', metin: '' }
  if (/^(-{3,}|\*{3,})$/.test(line)) return { tip: 'hr', metin: '' }
  if (/^[*-]\s/.test(line)) return { tip: 'madde', metin: line.replace(/^[*-]\s*/, '') }
  // Markdown başlığı: `#`…`######` hepsi tek seviye (h2).
  // Kapanış diyezleri (`## Başlık ##`) atılır; boş kalırsa başlık değildir.
  const md = /^#{1,6}\s+(\S.*)$/.exec(line)
  if (md) {
    const metin = md[1].replace(/\s+#+\s*$/, '').trim()
    if (metin && !/^#+$/.test(metin)) return { tip: 'baslik', metin }
  }
  if (/^\S{0,3}\s*\*\*.+\*\*/.test(line)) return { tip: 'baslik', metin: line }
  return { tip: 'p', metin: line }
}

// `**kalın**` | `*vurgu*`. Vurgu: açılış `*` kelime/yıldız karakterinden hemen sonra OLAMAZ (2*3),
// içerik boşlukla başlayıp bitemez, kapanıştan sonra kelime karakteri/yıldız gelemez.
// Kelime karakteri Unicode harf/rakam/alt çizgi (`\w` Türkçe harfleri kapsamaz: `*x*ğ`).
const INLINE_RE = /\*\*([^*]+)\*\*|(^|[^\p{L}\p{N}_*])\*([^*\s](?:[^*]*[^*\s])?)\*(?![\p{L}\p{N}_*])/gu

/** Satır içi parçalar: [{ t: 'text' | 'b' | 'em', v }]. */
export function satirParcalari(text) {
  const s = String(text ?? '')
  const out = []
  let last = 0
  let m
  INLINE_RE.lastIndex = 0
  while ((m = INLINE_RE.exec(s)) !== null) {
    if (m[1] !== undefined) {
      if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) })
      out.push({ t: 'b', v: m[1] })
    } else {
      const start = m.index + m[2].length
      if (start > last) out.push({ t: 'text', v: s.slice(last, start) })
      out.push({ t: 'em', v: m[3] })
    }
    last = m.index + m[0].length
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) })
  return out
}

/** Satır içi işaretsiz düz metin (meta açıklama / JSON-LD için). */
function duzMetin(text) {
  return satirParcalari(text).map((p) => p.v).join('')
}

/**
 * Rehberi tek satırlık düz özete çevirir: `---` satırları atılır, `**`/`*vurgu*`/madde işaretleri soyulur.
 * Kesme (slice) çağıranın işi.
 */
export function rehberOzet(content) {
  const parts = []
  for (const raw of String(content || '').split('\n')) {
    const { tip, metin } = satirTipi(raw)
    if (tip === 'bos' || tip === 'hr') continue
    parts.push(duzMetin(metin))
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

/** Satır içi parçaları HTML'e çevirir; `esc` HTML kaçış işlevidir (parça metinleri kaçışlanır). */
function parcalarHtml(text, esc) {
  return satirParcalari(text).map((p) =>
    p.t === 'b' ? `<strong>${esc(p.v)}</strong>`
      : p.t === 'em' ? `<em>${esc(p.v)}</em>`
        : esc(p.v)).join('')
}

/** Rehber gövdesini (h2/p/ul/hr) HTML olarak üretir. Başlık `<h1>` ve gezinme çağıranın işi. */
export function rehberHtml(content, esc) {
  let html = ''
  let inList = false
  const closeList = () => { if (inList) { html += '</ul>'; inList = false } }
  for (const raw of String(content || '').split('\n')) {
    const { tip, metin } = satirTipi(raw)
    if (tip === 'bos') { closeList(); continue }
    if (tip === 'madde') {
      if (!inList) { html += '<ul>'; inList = true }
      html += `<li>${parcalarHtml(metin, esc)}</li>`
      continue
    }
    closeList()
    if (tip === 'hr') html += '<hr>'
    else if (tip === 'baslik') html += `<h2>${parcalarHtml(metin, esc)}</h2>`
    else html += `<p>${parcalarHtml(metin, esc)}</p>`
  }
  closeList()
  return html
}
