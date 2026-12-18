/**
 * İl bazlı üniversite sayfası verisi (`/universiteler/:il`) — saf yardımcılar.
 * API `get_university_city` (backend/src/unisense/application/services/guide_service.py) ile BİREBİR aynı
 * kuralları uygular: üniversite sırası `(-department_count, fold_tr(name))`, program sırası
 * `(base_score is None, -(base_score or 0))` (eşitlikte orijinal sıra), `website` http/https süzgeci,
 * `dept_slug` yalnız rehberdeki slug'lar için. Prerender ve birim testleri aynı kodu kullanır.
 */
const FOLD = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u' }

/**
 * Python `d.get(k, varsayilan)`: anahtar varsa DEĞERİ (None/null dahil) döner, yoksa varsayılan.
 * (`||` değil: `null` alanlı kayıtta API null döndürür, JS `||` boş dizeye çevirirdi.)
 */
const getOr = (o, k, varsayilan) => (o != null && k in o ? o[k] : varsayilan)

/** Türkçe-güvenli küçük harf (İ→i, I→ı) — backend `tr_lower`. */
export function trLower(s) {
  return String(s ?? '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
}

/** `trLower` + Türkçe aksanları ASCII'ye katla — backend `fold_tr`. */
export function foldTr(s) {
  return trLower(s).replace(/[çğıöşüâîû]/g, (c) => FOLD[c] || c)
}

/** Backend `slugify`: fold_tr + `[^a-z0-9]+` → `-`, baştaki/sondaki `-` kırpılır. */
export function slugify(name) {
  return foldTr(name).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** Backend `_safe_http_url`: strip + yalnız http:// / https://; değilse boş dize. */
export function safeHttpUrl(url) {
  const s = String(url ?? '').trim()
  return s.startsWith('https://') || s.startsWith('http://') ? s : ''
}

/** Üniversite sırası: `(-int(department_count or 0), fold_tr(name))`; eşitlikte orijinal sıra korunur. */
export function siralaUniversiteler(unis) {
  return unis.slice().sort((a, b) => {
    const na = Math.trunc(Number(a.department_count) || 0)
    const nb = Math.trunc(Number(b.department_count) || 0)
    if (na !== nb) return nb - na
    const fa = foldTr(getOr(a, 'name', ''))
    const fb = foldTr(getOr(b, 'name', ''))
    return fa < fb ? -1 : fa > fb ? 1 : 0
  })
}

/**
 * Program sırası: `base_score` yoksa sona, gerisi azalan; eşitlikte orijinal sıra (kararlı sıralama).
 * Öğeler `{ d, r, u }` biçimindedir (`r` = sıralama kaydı ya da undefined).
 */
export function siralaProgramlar(progs) {
  return progs.slice().sort((a, b) => {
    const av = a.r?.base_score ?? null
    const bv = b.r?.base_score ?? null
    const an = av === null
    const bn = bv === null
    if (an !== bn) return an ? 1 : -1
    if (an) return 0
    return (Number(bv) || 0) - (Number(av) || 0)
  })
}

/** Tek program kaydı — API `top_programs[]` alanlarıyla aynı adlar/biçim. */
export function programKaydi(d, r, u, guideSlugs) {
  const gname = d.group_name || d.name || ''
  const gslug = slugify(gname)
  return {
    department_code: d.code,
    department_name: gname || getOr(d, 'name', ''),
    dept_slug: guideSlugs.has(gslug) ? gslug : null,
    university_name: getOr(u, 'name', ''),
    university_type: getOr(u, 'type', ''),
    score_type: getOr(d, 'score_type', ''),
    base_score: r?.base_score ?? null,
    base_rank: r?.base_rank ?? null,
    quota: r?.quota ?? null,
    scholarship: getOr(d, 'scholarship', ''),
  }
}

/**
 * Tek ilin gömülü verisini (`prerender-uni`) API yanıtıyla aynı biçimde kurar.
 * @param {object} p
 * @param {string} p.slug        il slug'ı
 * @param {string} p.city        il adı (ilk üniversitenin `city` alanı)
 * @param {object[]} p.unis      bu ildeki üniversiteler (dosya sırası)
 * @param {object[]} p.depts     bu ildeki programlar (dosya sırası, kod tekrarı yok)
 * @param {Map<string, object>} p.rankByCode  department_code → sıralama kaydı
 * @param {Map<string, object>} p.uniLookup   üniversite kodu → üniversite
 * @param {Set<string>} p.guideSlugs          rehberdeki bölüm slug'ları
 * @param {number|null} p.dataYili
 */
export function ilVerisiKur({ slug, city, unis, depts, rankByCode, uniLookup, guideSlugs, dataYili }) {
  const universities = siralaUniversiteler(unis).map((u) => ({
    code: getOr(u, 'code', ''),
    name: getOr(u, 'name', ''),
    type: getOr(u, 'type', ''),
    district: getOr(u, 'district', ''),
    founded_year: getOr(u, 'founded_year', null),
    department_count: getOr(u, 'department_count', 0),
    accreditation: getOr(u, 'accreditation', ''),
    website: safeHttpUrl(getOr(u, 'website', null)),
  }))
  const sirali = siralaProgramlar(
    depts.map((d) => ({ d, r: rankByCode.get(d.code), u: uniLookup.get(d.university_code) })),
  )
  const topPrograms = sirali.slice(0, 40).map(({ d, r, u }) => programKaydi(d, r, u, guideSlugs))
  const devletCount = universities.filter((u) => String(getOr(u, 'type', '')).toUpperCase().startsWith('DEVLET')).length
  const vakifCount = universities.filter((u) => String(getOr(u, 'type', '')).toUpperCase().includes('VAKIF')).length
  return {
    slug,
    city,
    data_yili: dataYili,
    uni_count: universities.length,
    devlet_count: devletCount,
    vakif_count: vakifCount,
    total_programs: depts.length,
    universities,
    top_programs: topPrograms,
  }
}
