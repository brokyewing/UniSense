/** Türkçe başlık biçimlendirme, soru eki uyumu ve küratörlü bölüm karşılaştırma çiftleri. */
import { TR_ILLER } from './iller'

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
 * `dil`/`DIL`/`Dil`/`DİL`/`yabancı dil` → `DİL`; `soz`/`söz`/`sözel` → `SÖZ`; `sayısal` → `SAY`;
 * `eşit ağırlık` → `EA`; diğerleri `toLocaleUpperCase('tr')`.
 * İzinli liste (hangi sınavda hangi tür geçerli) çağıranın işidir.
 */
export function normPuanTuru(raw: unknown): string {
  const u = String(raw ?? '').toLocaleUpperCase('tr')
  // ASCII yazımlar da tanınsın: Türkçe harfleri ASCII'ye katla, sonra eşle.
  const k = u.replace(/İ/g, 'I').replace(/Ş/g, 'S').replace(/Ğ/g, 'G').replace(/Ö/g, 'O').replace(/Ü/g, 'U').replace(/Ç/g, 'C')
  if (k === 'DIL' || k === 'YABANCI DIL') return 'DİL'
  if (k === 'SOZ' || k === 'SOZEL') return 'SÖZ'
  if (k === 'SAYISAL') return 'SAY'
  if (k === 'ESIT AGIRLIK') return 'EA'
  return u
}
/** İl adı karşılaştırma anahtarı: Türkçe büyük harf, `İ` → `I` (eski kayıtlardaki `IZMIR` ile `İZMİR` eşleşir). */
export function ilFold(s: unknown): string {
  return String(s ?? '').toLocaleUpperCase('tr').replace(/İ/g, 'I')
}

/** `TR_ILLER`'deki kanonik yazımı döndürür (IZMIR → İZMİR, KIRKLARELI → KIRKLARELİ); tanınmayan değer aynen döner. */
export function ilKanonik(c: string): string {
  return TR_ILLER.find((il) => ilFold(il) === ilFold(c)) ?? c
}

/** Kullanıcı girişi şehir adı: kırp + Türkçe büyük harf + tanınıyorsa kanonik il yazımı (izmir → İZMİR). */
export function normIlAdi(raw: unknown): string {
  return ilKanonik(String(raw ?? '').trim().toLocaleUpperCase('tr'))
}

/**
 * Türkçe güvenli "içerir" (burs/ücret rozetleri): iki taraf `toLocaleLowerCase('tr')` + `ı→i` katlanır,
 * böylece ÜCRETSİZ, ÜCRETSIZ, PARALI, Burslu hepsi eşleşir (JS `/i` İ/i ve I/ı'yı eşlemez).
 */
export function trIcerir(deger: unknown, ...parcalar: string[]): boolean {
  if (deger == null) return false
  const k = (s: string) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i')
  const d = k(String(deger))
  return parcalar.some((p) => d.includes(k(p)))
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
