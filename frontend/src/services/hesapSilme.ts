/**
 * Hesap silme akışı — web (Profil) ve /hesap-silme sayfası ortak kullanır.
 *
 * Yol: yeniden doğrula → ID token tazele → yazan dinleyicileri durdur →
 * POST /api/v1/hesap/sil (retries: 0). Başarıda signOut + yerel temizlik.
 * Yalnız 503 `hizmet_hazir_degil` (sunucu yapılandırması eksik; hiçbir şey silinmedi)
 * eski istemci yoluna düşer. 502 / ağ hatası yedeğe GEÇMEZ: sunucu kısmen silmiş
 * olabilir, tekrar denemek güvenlidir.
 *
 * Belirsiz sonuç (zaman aşımı, 5xx, ağ): sunucu silmeyi bitirmiş olabilir →
 * `user.reload()` ile hesabın varlığı kontrol edilir; hesap yoksa başarı sayılır.
 */
import type { User } from 'firebase/auth'
import {
  auth,
  logout,
  reauthenticateForDelete,
  deleteAccountDataClientSide,
  deleteAccountAndData,
  clearLocalAccountData,
} from './auth'
import { apiFetch, ApiError } from './api'
import { freezeAndDetachListeners, thawListeners, markUidDeleted } from './firestore-core'
import { resetIdentity } from '../lib/analytics'

export const HESAP_SIL_PATH = '/api/v1/hesap/sil'
/** Silme uzun sürebilir (sunucu Firestore + Auth siler); varsayılan 65 sn yetmeyebilir. */
export const HESAP_SIL_TIMEOUT_MS = 120_000

export type HesapSilmeHataKodu =
  | 'yeniden_giris'   // yeniden doğrulama ikinci kez de yetmedi
  | 'oturum'          // token geçersiz / iptal; çıkış yapıldı
  | 'hesap_degisti'   // başka sekmede hesap değişti
  | 'cok_deneme'      // 429
  | 'tamamlanamadi'   // silinmedi (ya da kısmen) — tekrar denemek güvenli
  | 'belirsiz'        // sonuç doğrulanamadı

export class HesapSilmeHatasi extends Error {
  kod: HesapSilmeHataKodu
  constructor(kod: HesapSilmeHataKodu, message: string) {
    super(message)
    this.name = 'HesapSilmeHatasi'
    this.kod = kod
  }
}

export interface HesapSilSonuc {
  /** Silmeyi hangi yol yaptı. */
  yol: 'backend' | 'istemci'
}

const YENILE = 'Sayfayı yenileyip tekrar dene.'

/** `VITE_HESAP_SIL_BACKEND=false` ise doğrudan eski istemci yolu çalışır (geri dönüş bayrağı). */
function backendAcik(): boolean {
  return String(import.meta.env.VITE_HESAP_SIL_BACKEND ?? '').trim().toLowerCase() !== 'false'
}

/** Çağrı, kartı açan kullanıcıyla aynı hesap adına yapılmalı (sekmeler arası hesap değişimi). */
function ayniHesapMi(user: User): void {
  if (auth?.currentUser?.uid !== user.uid) {
    throw new HesapSilmeHatasi('hesap_degisti', `Oturum başka bir hesaba geçmiş görünüyor; hiçbir şey silinmedi. ${YENILE}`)
  }
}

async function cagir(user: User): Promise<void> {
  ayniHesapMi(user)
  // Token'ı doğruladığımız user'dan alıp doğrudan apiFetch'e geçiriyoruz:
  // currentUser yeniden okunursa kontrol ile gönderim arasında hesap değişebilir.
  const token = await user.getIdToken(true)
  const yanit = await apiFetch(HESAP_SIL_PATH, {
    method: 'POST',
    body: {},
    token,
    retries: 0,
    timeout: HESAP_SIL_TIMEOUT_MS,
  })
  if (yanit?.silindi !== true) {
    // 200 ama beklenen gövde yok: sonuç belirsiz sayılır (reload ile doğrulanır).
    throw new ApiError('Beklenmeyen yanıt', 200)
  }
}

/** Silme tamamlandı (veya yedek yol bitti): analitik kimliği sıfırla, çıkış yap, yerel veriyi temizle. */
async function bitir(uid: string): Promise<void> {
  markUidDeleted(uid)
  try { resetIdentity() } catch { /* analitik kapalı olabilir */ }
  try {
    await logout()
  } catch {
    /* hesap zaten silindi; çıkış hatası akışı bozmasın */
  } finally {
    clearLocalAccountData()
  }
}

/** Belirsiz sonuç: hesap sunucuda gerçekten silinmiş mi? */
async function hesapSilindiMi(user: User): Promise<'evet' | 'hayir' | 'bilinmiyor'> {
  try {
    await user.reload()
    return 'hayir'
  } catch (e: any) {
    const c = String(e?.code ?? e?.message ?? '')
    if (c.includes('user-not-found') || c.includes('user-token-expired')) return 'evet'
    return 'bilinmiyor'
  }
}

/** Sonucu kesin olarak "silinmedi" olan durumlar (4xx ve 502 upstream_error). */
function kesinSilinmedi(e: ApiError): boolean {
  if (e.status === 502) return e.code === 'upstream_error'
  return e.status >= 400 && e.status < 500 && e.status !== 408
}

export async function hesabiSil(user: User, currentPassword?: string): Promise<HesapSilSonuc> {
  if (!auth) throw new Error('Firebase Auth yok')
  ayniHesapMi(user)

  if (!backendAcik()) {
    await deleteAccountAndData(user, currentPassword)
    try { resetIdentity() } catch { /* analitik kapalı olabilir */ }
    return { yol: 'istemci' }
  }

  // Yeniden doğrulama TEK kez (yanlış şifre / kapatılan pencere burada fırlar, hiçbir şey silinmez).
  await reauthenticateForDelete(user, currentPassword)

  // Yazan dinleyiciler çağrıdan ÖNCE durdurulur; silinen belgeler yeniden yaratılmasın.
  freezeAndDetachListeners()

  try {
    let yenidenDenendi = false
    for (;;) {
      try {
        await cagir(user)
        await bitir(user.uid)
        return { yol: 'backend' }
      } catch (e) {
        if (e instanceof HesapSilmeHatasi) throw e

        if (e instanceof ApiError) {
          if (e.status === 503 && e.code === 'hizmet_hazir_degil') {
            // Sunucu hazır değil, hiçbir şey silinmedi → eski istemci yolu (yeniden doğrulama tekrarlanmaz).
            await deleteAccountDataClientSide(user)
            await bitir(user.uid)
            return { yol: 'istemci' }
          }

          if (e.status === 401 && e.code === 'yeniden_giris_gerekli') {
            if (yenidenDenendi) {
              throw new HesapSilmeHatasi('yeniden_giris', `Güvenlik için yeniden giriş gerekiyor. Çıkış yapıp tekrar giriş yaparak dene.`)
            }
            yenidenDenendi = true
            await reauthenticateForDelete(user, currentPassword)
            continue
          }

          if (e.status === 401) {
            try { await logout() } catch { /* oturum zaten geçersiz */ }
            throw new HesapSilmeHatasi('oturum', 'Oturumun geçersiz olduğu için çıkış yapıldı. Lütfen tekrar giriş yapıp yeniden dene.')
          }

          if (e.status === 429) {
            throw new HesapSilmeHatasi('cok_deneme', 'Çok fazla deneme yapıldı. Biraz sonra tekrar dene.')
          }

          if (e.status === 502 && e.code === 'upstream_error') {
            throw new HesapSilmeHatasi('tamamlanamadi', `Silme tamamlanamadı. Hesabın silinmedi; tekrar denemek güvenli. ${YENILE}`)
          }

          if (kesinSilinmedi(e)) {
            throw new HesapSilmeHatasi('tamamlanamadi', `Silme tamamlanamadı. ${YENILE}`)
          }
        }

        // Belirsiz sonuç (408, 500, 504, kodsuz 502/503, ağ hatası, beklenmeyen 200): hesap duruyor mu?
        const durum = await hesapSilindiMi(user)
        if (durum === 'evet') {
          await bitir(user.uid)
          return { yol: 'backend' }
        }
        if (durum === 'hayir') {
          throw new HesapSilmeHatasi('tamamlanamadi', `Silme tamamlanamadı; işlem kısmen yapılmış olabilir. Tekrar denemek güvenli. ${YENILE}`)
        }
        throw new HesapSilmeHatasi('belirsiz', `Silmenin sonucu doğrulanamadı. Bağlantını kontrol et; giriş yapabiliyorsan hesabın duruyordur. ${YENILE}`)
      }
    }
  } finally {
    // Başarıda oturum kapalı; sonraki girişte dinleyiciler normal açılsın (silinen uid yazma korumasında kalır).
    thawListeners()
  }
}

/** Firebase / servis hatasını kullanıcıya gösterilecek Türkçe metne çevirir. */
export function authHataMetni(e: any): string {
  if (e instanceof HesapSilmeHatasi) return e.message
  const m = e?.message || String(e)
  if (m.includes('wrong-password') || m.includes('invalid-credential')) return 'Mevcut şifren yanlış'
  if (m.includes('weak-password')) return 'Yeni şifre çok zayıf'
  if (m.includes('requires-recent-login')) return 'Yeniden giriş yapman gerek (güvenlik)'
  if (m.includes('popup-closed-by-user') || m.includes('cancelled-popup-request')) {
    return 'Google doğrulama penceresi kapatıldı'
  }
  return m.slice(0, 200)
}
