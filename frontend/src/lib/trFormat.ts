/** Türkçe başlık biçimlendirme, soru eki uyumu ve küratörlü bölüm karşılaştırma çiftleri. */

const FOLD_TR: Record<string, string> = {
  ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u',
}

export function slugifyTr(s: string): string {
  return (s || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/[çğıöşüâîû]/g, (c) => FOLD_TR[c] || c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

export function trTitleCase(raw: string, opts: { shortKibris?: boolean } = {}): string {
  const s = (raw || '').trim()
  if (!s) return ''
  const low = s.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
  if (low === 'kıbrıs' || low === 'kibris') return opts.shortKibris ? 'Kıbrıs' : 'Kıbrıs (KKTC)'
  return low
    .split(/\s+/)
    .map((w) => {
      if (!w) return ''
      const first = w[0]
      const up = first === 'i' ? 'İ' : first === 'ı' ? 'I' : first.toLocaleUpperCase('tr-TR')
      return up + w.slice(1)
    })
    .join(' ')
}

export function miEki(word: string): 'mı' | 'mi' | 'mu' | 'mü' {
  const low = (word || '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase()
  const vowels = low.match(/[aeıioöuü]/g)
  const last = vowels?.[vowels.length - 1]
  if (last === 'a' || last === 'ı') return 'mı'
  if (last === 'e' || last === 'i') return 'mi'
  if (last === 'o' || last === 'u') return 'mu'
  if (last === 'ö' || last === 'ü') return 'mü'
  return 'mi'
}

/**
 * Puan türü (SAY/EA/SÖZ/DİL/TYT): Türkçe duyarlı büyütme + ASCII yazımları kanonik biçime çeker.
 * `dil`/`DIL`/`Dil`/`DİL` → `DİL`; `soz`/`söz`/`SOZ`/`SÖZ` → `SÖZ`; diğerleri `toLocaleUpperCase('tr')`.
 * İzinli liste (hangi sınavda hangi tür geçerli) çağıranın işidir.
 */
export function normPuanTuru(raw: unknown): string {
  const u = String(raw ?? '').toLocaleUpperCase('tr')
  if (u === 'DIL' || u === 'DİL') return 'DİL'
  if (u === 'SOZ' || u === 'SÖZ') return 'SÖZ'
  return u
}
export const POPULAR_VS_SLUGS: Array<[string, string, string, string]> = [
  ['bilgisayar-muhendisligi', 'yazilim-muhendisligi', 'Bilgisayar Mühendisliği', 'Yazılım Mühendisliği'],
  ['bilgisayar-muhendisligi', 'yapay-zeka-muhendisligi', 'Bilgisayar Mühendisliği', 'Yapay Zeka Mühendisliği'],
  ['bilgisayar-muhendisligi', 'endustri-muhendisligi', 'Bilgisayar Mühendisliği', 'Endüstri Mühendisliği'],
  ['yonetim-bilisim-sistemleri', 'bilgisayar-muhendisligi', 'Yönetim Bilişim Sistemleri', 'Bilgisayar Mühendisliği'],
  ['yazilim-muhendisligi', 'yapay-zeka-muhendisligi', 'Yazılım Mühendisliği', 'Yapay Zeka Mühendisliği'],
  ['elektrik-elektronik-muhendisligi', 'bilgisayar-muhendisligi', 'Elektrik-Elektronik Mühendisliği', 'Bilgisayar Mühendisliği'],
  ['makine-muhendisligi', 'endustri-muhendisligi', 'Makine Mühendisliği', 'Endüstri Mühendisliği'],
  ['ucak-muhendisligi', 'havacilik-ve-uzay-muhendisligi', 'Uçak Mühendisliği', 'Havacılık ve Uzay Mühendisliği'],
  ['tip', 'dis-hekimligi', 'Tıp', 'Diş Hekimliği'],
  ['dis-hekimligi', 'eczacilik', 'Diş Hekimliği', 'Eczacılık'],
  ['hemsirelik', 'ebelik', 'Hemşirelik', 'Ebelik'],
  ['beslenme-ve-diyetetik', 'fizyoterapi-ve-rehabilitasyon', 'Beslenme ve Diyetetik', 'Fizyoterapi ve Rehabilitasyon'],
  ['hukuk', 'psikoloji', 'Hukuk', 'Psikoloji'],
  ['psikoloji', 'rehberlik-ve-psikolojik-danismanlik', 'Psikoloji', 'Rehberlik ve Psikolojik Danışmanlık'],
  ['isletme', 'iktisat', 'İşletme', 'İktisat'],
  ['mimarlik', 'ic-mimarlik', 'Mimarlık', 'İç Mimarlık'],
  ['okul-oncesi-ogretmenligi', 'sinif-ogretmenligi', 'Okul Öncesi Öğretmenliği', 'Sınıf Öğretmenliği'],
  ['bilgisayar-programciligi', 'web-tasarimi-ve-kodlama', 'Bilgisayar Programcılığı', 'Web Tasarımı ve Kodlama'],
  ['ilk-ve-acil-yardim', 'tibbi-goruntuleme-teknikleri', 'İlk ve Acil Yardım', 'Tıbbi Görüntüleme Teknikleri'],
  ['gastronomi-ve-mutfak-sanatlari', 'ascilik', 'Gastronomi ve Mutfak Sanatları', 'Aşçılık'],
]
