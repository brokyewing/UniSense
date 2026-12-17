/**
 * Prerender verisini HTML'e gömme / istemcide okuma — TEK KAYNAK.
 * Prerender (scripts/prerender.mjs) `jsonGom` ile `<script type="application/json" id="...">` üretir;
 * istemci (src/lib/prerenderData.ts) aynı `id` ile `jsonOku` kullanır. Saf ESM, yan etkisiz.
 */

/**
 * JSON'u `<script>` içine güvenle gömmek için kaçışlar: `<` (→ `</script>`, `<!--` ile kırılamaz),
 * `>` ve `&` ile satır ayraçları U+2028/U+2029. JSON.parse bunları aynen geri çözer.
 */
export function jsonGuvenli(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029')
}

/** `id` yalnız güvenli karakterler içermeli (öznitelik enjeksiyonu yok). */
export function jsonGom(id, obj) {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error(`prerender-data: geçersiz id: ${id}`)
  return `<script type="application/json" id="${id}">${jsonGuvenli(obj)}</script>`
}

/** Gömülü JSON'u okur; yoksa ya da bozuksa `null`. `doc` test için verilebilir. */
export function jsonOku(id, doc = typeof document !== 'undefined' ? document : null) {
  try {
    const el = doc && doc.getElementById(id)
    if (!el || !el.textContent) return null
    return JSON.parse(el.textContent)
  } catch {
    return null
  }
}
