import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const h = vi.hoisted(() => ({
  getIdToken: vi.fn(),
  reload: vi.fn(),
  authMock: { currentUser: null as any },
  logout: vi.fn(),
  reauth: vi.fn(),
  clientDelete: vi.fn(),
  legacyDelete: vi.fn(),
  clearLocal: vi.fn(),
  freeze: vi.fn(),
  thaw: vi.fn(),
  markUidDeleted: vi.fn(),
  resetIdentity: vi.fn(),
}))

vi.mock('./auth', () => ({
  auth: h.authMock,
  logout: h.logout,
  reauthenticateForDelete: h.reauth,
  deleteAccountDataClientSide: h.clientDelete,
  deleteAccountAndData: h.legacyDelete,
  clearLocalAccountData: h.clearLocal,
}))
vi.mock('./firestore-core', () => ({
  freezeAndDetachListeners: h.freeze,
  thawListeners: h.thaw,
  markUidDeleted: h.markUidDeleted,
}))
vi.mock('../lib/analytics', () => ({ resetIdentity: h.resetIdentity }))

import { hesabiSil, HesapSilmeHatasi, HESAP_SIL_PATH, HESAP_SIL_TIMEOUT_MS } from './hesapSilme'
import { apiFetch, ApiError } from './api'

const user: any = { uid: 'u1', getIdToken: h.getIdToken, reload: h.reload }

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const apiErr = (status: number, code: string) =>
  json(status, { error: { code, message: 'x', details: {} } })

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  Object.values(h).forEach((v: any) => typeof v?.mockReset === 'function' && v.mockReset())
  h.authMock.currentUser = user
  h.getIdToken.mockResolvedValue('tok')
  h.reload.mockResolvedValue(undefined) // hesap duruyor
  h.logout.mockResolvedValue(undefined)
  h.reauth.mockResolvedValue(undefined)
  h.clientDelete.mockResolvedValue(undefined)
  h.legacyDelete.mockResolvedValue(undefined)
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

async function hata(p: Promise<unknown>): Promise<HesapSilmeHatasi> {
  try {
    await p
  } catch (e) {
    return e as HesapSilmeHatasi
  }
  throw new Error('hata bekleniyordu, fırlatılmadı')
}

describe('hesabiSil — backend yolu', () => {
  it('200 → signOut + yerel temizlik, fetch tam 1 kez, retries=0 ve doğru istek', async () => {
    fetchMock.mockResolvedValue(json(200, { silindi: true }))

    const sonuc = await hesabiSil(user, 'sifre')

    expect(sonuc).toEqual({ yol: 'backend' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain(HESAP_SIL_PATH)
    expect(init.method).toBe('POST')
    expect(init.body).toBe('{}')
    expect(init.headers.Authorization).toBe('Bearer tok')
    expect(h.getIdToken).toHaveBeenCalledWith(true)
    expect(h.reauth).toHaveBeenCalledTimes(1)
    expect(h.logout).toHaveBeenCalledTimes(1)
    expect(h.clearLocal).toHaveBeenCalledTimes(1)
    expect(h.markUidDeleted).toHaveBeenCalledWith('u1')
    expect(h.resetIdentity).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).not.toHaveBeenCalled()
    // dinleyiciler çağrıdan ÖNCE durdurulur, iş bitince çözülür
    expect(h.freeze.mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0])
    expect(h.thaw).toHaveBeenCalled()
  })

  it('Authorization başlığı user.getIdToken(true) çıktısıdır; currentUser farklı token dönse bile', async () => {
    const currentGetIdToken = vi.fn().mockResolvedValue('yanlis-hesap-tokeni')
    h.authMock.currentUser = { uid: 'u1', getIdToken: currentGetIdToken }
    fetchMock.mockResolvedValue(json(200, { silindi: true }))

    await hesabiSil(user, 'sifre')

    expect(h.getIdToken).toHaveBeenCalledWith(true)
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer tok')
    expect(currentGetIdToken).not.toHaveBeenCalled()
  })

  it('yeniden_giris_gerekli tekrarında taze token yeniden alınır ve gönderilir', async () => {
    h.getIdToken.mockResolvedValueOnce('ilk-token').mockResolvedValueOnce('taze-token')
    fetchMock
      .mockResolvedValueOnce(apiErr(401, 'yeniden_giris_gerekli'))
      .mockResolvedValueOnce(json(200, { silindi: true }))

    await hesabiSil(user, 'sifre')

    expect(h.getIdToken).toHaveBeenCalledTimes(2)
    expect(h.getIdToken).toHaveBeenNthCalledWith(1, true)
    expect(h.getIdToken).toHaveBeenNthCalledWith(2, true)
    expect(fetchMock.mock.calls.map((c) => c[1].headers.Authorization)).toEqual(['Bearer ilk-token', 'Bearer taze-token'])
  })

  it('200 ama silindi !== true → başarı sayılmaz, hesap durumu reload ile doğrulanır', async () => {
    fetchMock.mockResolvedValue(json(200, { silindi: false }))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(h.reload).toHaveBeenCalledTimes(1)
    expect(e.kod).toBe('tamamlanamadi')
    expect(h.logout).not.toHaveBeenCalled()
  })

  it('uzun zaman aşımı kullanılır (120 sn)', async () => {
    const timer = vi.spyOn(globalThis, 'setTimeout')
    fetchMock.mockResolvedValue(json(200, { silindi: true }))

    await hesabiSil(user, 'sifre')

    expect(timer.mock.calls.some((c) => c[1] === HESAP_SIL_TIMEOUT_MS)).toBe(true)
  })

  it('503 hizmet_hazir_degil → yedek yol çalışır, yeniden doğrulama tekrarlanmaz', async () => {
    fetchMock.mockResolvedValue(apiErr(503, 'hizmet_hazir_degil'))

    const sonuc = await hesabiSil(user, 'sifre')

    expect(sonuc).toEqual({ yol: 'istemci' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).toHaveBeenCalledWith(user)
    expect(h.reauth).toHaveBeenCalledTimes(1)
    expect(h.logout).toHaveBeenCalledTimes(1)
    expect(h.clearLocal).toHaveBeenCalledTimes(1)
  })

  it('503 ama başka kod (örn. ağ geçidi) → yedek YOK, reload ile doğrulanır', async () => {
    fetchMock.mockResolvedValue(json(503, { detail: 'Service Unavailable' }))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e).toBeInstanceOf(HesapSilmeHatasi)
    expect(e.kod).toBe('tamamlanamadi') // reload: hesap duruyor
    expect(h.reload).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('502 upstream_error → yedek YOK, tekrar denenmez, kesin "silinmedi" mesajı', async () => {
    fetchMock.mockResolvedValue(apiErr(502, 'upstream_error'))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('tamamlanamadi')
    expect(e.message).toMatch(/hesabın silinmedi/i)
    expect(h.reload).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).not.toHaveBeenCalled()
    expect(h.logout).not.toHaveBeenCalled()
    expect(h.clearLocal).not.toHaveBeenCalled()
    expect(h.thaw).toHaveBeenCalled()
  })

  it('ağ hatası → yedek YOK, reload ile doğrulanır', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('tamamlanamadi')
    expect(h.reload).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).not.toHaveBeenCalled()
    expect(h.logout).not.toHaveBeenCalled()
  })

  it('belirsiz sonuç + reload "kullanıcı yok" → silinmiş sayılır, temizlik yapılır', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    h.reload.mockRejectedValue(Object.assign(new Error('no user'), { code: 'auth/user-not-found' }))

    const sonuc = await hesabiSil(user, 'sifre')

    expect(h.reload).toHaveBeenCalledTimes(1)
    expect(sonuc).toEqual({ yol: 'backend' })
    expect(h.logout).toHaveBeenCalledTimes(1)
    expect(h.clearLocal).toHaveBeenCalledTimes(1)
    expect(h.markUidDeleted).toHaveBeenCalledWith('u1')
    expect(h.resetIdentity).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).not.toHaveBeenCalled()
  })

  it('belirsiz sonuç + reload başka hata → belirsiz, oturum açık kalır', async () => {
    fetchMock.mockResolvedValue(json(504, { detail: 'Gateway Timeout' }))
    h.reload.mockRejectedValue(new Error('offline'))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('belirsiz')
    expect(h.logout).not.toHaveBeenCalled()
    expect(h.clearLocal).not.toHaveBeenCalled()
  })

  it('401 yeniden_giris_gerekli → bir kez yeniden doğrulayıp tekrar dener', async () => {
    fetchMock
      .mockResolvedValueOnce(apiErr(401, 'yeniden_giris_gerekli'))
      .mockResolvedValueOnce(json(200, { silindi: true }))

    const sonuc = await hesabiSil(user, 'sifre')

    expect(sonuc).toEqual({ yol: 'backend' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(h.reauth).toHaveBeenCalledTimes(2)
    expect(h.logout).toHaveBeenCalledTimes(1)
  })

  it('401 yeniden_giris_gerekli iki kez → anlaşılır hata, üçüncü deneme yok', async () => {
    fetchMock.mockImplementation(async () => apiErr(401, 'yeniden_giris_gerekli'))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('yeniden_giris')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(h.reauth).toHaveBeenCalledTimes(2)
    expect(h.clientDelete).not.toHaveBeenCalled()
  })

  it.each(['oturum_gecersiz', 'auth_required'])('401 %s → çıkış yapılır, tekrar giriş istenir', async (kod) => {
    fetchMock.mockResolvedValue(apiErr(401, kod))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('oturum')
    expect(e.message).toMatch(/tekrar giriş/i)
    expect(h.logout).toHaveBeenCalledTimes(1)
    expect(h.clearLocal).not.toHaveBeenCalled()
    expect(h.clientDelete).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('429 (gövde JSON değil) → "çok fazla deneme" mesajı', async () => {
    fetchMock.mockResolvedValue(new Response('5 per 1 hour', { status: 429 }))

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('cok_deneme')
    expect(e.message).toMatch(/çok fazla deneme/i)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(h.clientDelete).not.toHaveBeenCalled()
  })

  it('yeniden doğrulama başarısızsa istek atılmaz, dinleyiciler durdurulmaz', async () => {
    h.reauth.mockRejectedValue(new Error('auth/wrong-password'))

    await expect(hesabiSil(user, 'yanlis')).rejects.toThrow('wrong-password')

    expect(fetchMock).not.toHaveBeenCalled()
    expect(h.freeze).not.toHaveBeenCalled()
  })

  it('auth.currentUser başka hesapsa hiçbir istek atılmaz (sekmeler arası yarış)', async () => {
    h.authMock.currentUser = { uid: 'baska' }

    const e = await hata(hesabiSil(user, 'sifre'))

    expect(e.kod).toBe('hesap_degisti')
    expect(e.message).toMatch(/yenileyip/i)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(h.reauth).not.toHaveBeenCalled()
    expect(h.freeze).not.toHaveBeenCalled()
    expect(h.logout).not.toHaveBeenCalled()
  })
})

describe('hesabiSil — geri dönüş bayrağı', () => {
  it('VITE_HESAP_SIL_BACKEND=false → doğrudan eski yol, fetch yok', async () => {
    vi.stubEnv('VITE_HESAP_SIL_BACKEND', 'false')

    const sonuc = await hesabiSil(user, 'sifre')

    expect(sonuc).toEqual({ yol: 'istemci' })
    expect(h.legacyDelete).toHaveBeenCalledWith(user, 'sifre')
    expect(h.resetIdentity).toHaveBeenCalledTimes(1)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(h.reauth).not.toHaveBeenCalled()
  })
})

describe('apiFetch — ApiError.code', () => {
  it('401 gövdesindeki error.code okunur; mesaj eskisi gibi kalır', async () => {
    fetchMock.mockResolvedValue(apiErr(401, 'oturum_gecersiz'))

    const e = await apiFetch('/api/v1/x').catch((x) => x)

    expect(e).toBeInstanceOf(ApiError)
    expect(e.status).toBe(401)
    expect(e.code).toBe('oturum_gecersiz')
    expect(e.message).toBe('Bu özellik için giriş yapmalısın.')
  })

  it('JSON olmayan 401 → code undefined, davranış değişmez', async () => {
    fetchMock.mockResolvedValue(new Response('nope', { status: 401 }))

    const e = await apiFetch('/api/v1/x').catch((x) => x)

    expect(e.status).toBe(401)
    expect(e.code).toBeUndefined()
    expect(e.message).toBe('Bu özellik için giriş yapmalısın.')
  })

  it('token seçeneği verilirse currentUser.getIdToken() çağrılmaz', async () => {
    const currentGetIdToken = vi.fn().mockResolvedValue('yanlis-hesap-tokeni')
    h.authMock.currentUser = { getIdToken: currentGetIdToken }
    fetchMock.mockResolvedValue(json(200, {}))

    await apiFetch('/api/v1/x', { token: 'sabit-token' })

    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer sabit-token')
    expect(currentGetIdToken).not.toHaveBeenCalled()
  })

  it('503 gövdesindeki error.code okunur', async () => {
    fetchMock.mockResolvedValue(apiErr(503, 'hizmet_hazir_degil'))

    const e = await apiFetch('/api/v1/x', { retries: 0 }).catch((x) => x)

    expect(e.status).toBe(503)
    expect(e.code).toBe('hizmet_hazir_degil')
  })
})
