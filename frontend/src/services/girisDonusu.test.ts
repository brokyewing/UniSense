import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { donusAl, donusIsaretle } from './girisDonusu'

const KEY = 'unisense_giris_donusu'

beforeEach(() => sessionStorage.clear())
afterEach(() => vi.restoreAllMocks())

describe('girisDonusu — izin listesi ve TTL', () => {
  it('yalnız /hesap-silme işaretlenir; başka yol depoya yazılmaz', () => {
    donusIsaretle('/baska-sayfa')
    expect(sessionStorage.getItem(KEY)).toBeNull()

    donusIsaretle('/hesap-silme')
    expect(sessionStorage.getItem(KEY)).toContain('/hesap-silme')
  })

  it('geçerli işaret tek kullanımlıktır: okunur okunmaz silinir', () => {
    donusIsaretle('/hesap-silme')
    expect(donusAl()).toBe('/hesap-silme')
    expect(sessionStorage.getItem(KEY)).toBeNull()
    expect(donusAl()).toBeNull()
  })

  it('süresi dolmuş işaret reddedilir ve silinir', () => {
    const simdi = 1_800_000_000_000
    vi.spyOn(Date, 'now').mockReturnValue(simdi)
    donusIsaretle('/hesap-silme')
    vi.spyOn(Date, 'now').mockReturnValue(simdi + 10 * 60 * 1000 + 1)

    expect(donusAl()).toBeNull()
    expect(sessionStorage.getItem(KEY)).toBeNull()
  })

  it.each(['/\\evil.com', '//evil.com', '/baska-sayfa', 'https://evil.com'])(
    'izin listesi dışı hedef (%s) reddedilir ve silinir',
    (to) => {
      sessionStorage.setItem(KEY, JSON.stringify({ to, t: Date.now() }))
      expect(donusAl()).toBeNull()
      expect(sessionStorage.getItem(KEY)).toBeNull()
    },
  )

  it('bozuk / eksik işaret reddedilir ve silinir', () => {
    sessionStorage.setItem(KEY, '{bozuk')
    expect(donusAl()).toBeNull()
    expect(sessionStorage.getItem(KEY)).toBeNull()

    sessionStorage.setItem(KEY, JSON.stringify({ to: '/hesap-silme' }))
    expect(donusAl()).toBeNull()
    expect(sessionStorage.getItem(KEY)).toBeNull()
  })
})
