/**
 * Girişten sonra belirli bir sayfaya dönme (Login her zaman '/' adresine gider).
 * Sayfa `donusIsaretle` ile işaretler; App, girişli kullanıcı '/' adresindeyken `donusAl` ile tüketir.
 *
 * İzin listesi açık yönlendirmeyi engeller: yalnız `/hesap-silme` kabul edilir.
 * İşaret tek kullanımlıktır — okunur okunmaz silinir, böylece sonraki normal giriş
 * '/' üzerinde kalır.
 */
const KEY = 'unisense_giris_donusu'
const TTL_MS = 10 * 60 * 1000
const IZINLI = new Set(['/hesap-silme'])

function izinli(to: unknown): to is string {
  return typeof to === 'string' && IZINLI.has(to)
}

/** Yalnız izin listesindeki sayfalar işaret bırakabilir (kaynak: /hesap-silme). */
export function donusIsaretle(to: string): void {
  if (!izinli(to)) return
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ to, t: Date.now() }))
  } catch { /* depolama kapalı: dönüş yok, sorun değil */ }
}

/** Geçerli bir işaret varsa hedef yolu verir ve işareti hemen siler; yoksa null. */
export function donusAl(): string | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    if (!raw) return null
    sessionStorage.removeItem(KEY)
    const { to, t } = JSON.parse(raw)
    if (!izinli(to)) return null
    if (typeof t !== 'number' || Date.now() - t > TTL_MS || t > Date.now()) return null
    return to
  } catch {
    return null
  }
}
