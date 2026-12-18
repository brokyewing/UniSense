import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { matchRoutes } from 'react-router-dom'

vi.mock('../components/three/LazyBackgroundScene', () => ({ default: () => null }))

import { appRoutes, PAGE_PATHS, LEGACY_ROUTES, preloadRoute, withReload, CHUNK_RELOAD_KEY } from './appRoutes'

const loadOf = (path: string) => {
  const m = matchRoutes(appRoutes, path) || []
  return (m[m.length - 1]?.route.handle as { load?: () => Promise<unknown> } | undefined)?.load
}

// Gerçek bir URL örneği (parametreli rotalar için).
const ornek = (p: string) => p
  .replace(':slug', 'ornek-slug').replace(':ilSlug', 'istanbul').replace(':vsSlug', 'a-vs-b')

describe('appRoutes: rota tablosu tek kaynak', () => {
  it('31 sayfa rotası (25+ benzersiz sayfa yolu), her biri bir yükleyiciye eşleşir', () => {
    expect(PAGE_PATHS.length).toBe(31)
    for (const p of PAGE_PATHS) {
      const load = loadOf(ornek(p))
      expect(load, `yükleyici yok: ${p}`).toBeTypeOf('function')
    }
  })

  it('eski adresler yönlendirir (yükleyici yok), bilinmeyen yol 404 rotasına düşer', () => {
    for (const [from] of LEGACY_ROUTES) expect(loadOf(from), from).toBeUndefined()
    const m = matchRoutes(appRoutes, '/yok-boyle-bir-sayfa') || []
    expect(m[m.length - 1]?.route.path).toBe('*')
  })

  it('aynı sayfa bileşeni farklı rotalarda aynı yükleyiciyi paylaşır (Calisma sekmeleri, Universiteler)', () => {
    expect(loadOf('/konular')).toBe(loadOf('/deneme'))
    expect(loadOf('/universiteler')).toBe(loadOf('/universiteler/istanbul'))
    expect(loadOf('/lgs')).toBe(loadOf('/lgs/ankara'))
  })

  it('preloadRoute: eşleşen sayfa modülünü yükler; eşleşmeyen/yönlendirme hata vermez', async () => {
    await expect(preloadRoute('/universiteler/istanbul')).resolves.toBeUndefined()
    await expect(preloadRoute('/yok-boyle-bir-sayfa')).resolves.toBeUndefined()
    await expect(preloadRoute('/home')).resolves.toBeUndefined()
  })
})

describe('appRoutes: parça yükleme reload döngü koruması', () => {
  const reload = vi.fn()
  const hata = new Error('ChunkLoadError')

  beforeEach(() => {
    sessionStorage.clear()
    reload.mockReset()
    vi.stubGlobal('location', { ...window.location, reload })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('ilk parça hatasında anahtar yazılır ve reload 1 kez çağrılır; hata yukarı fırlar', async () => {
    const load = withReload(() => Promise.reject(hata))

    await expect(load()).rejects.toBe(hata)

    expect(sessionStorage.getItem(CHUNK_RELOAD_KEY)).toBe('1')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('anahtar varken ikinci hatada reload ÇAĞRILMAZ, hata yukarı fırlar', async () => {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
    const load = withReload(() => Promise.reject(hata))

    await expect(load()).rejects.toBe(hata)

    expect(reload).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(CHUNK_RELOAD_KEY)).toBe('1')
  })

  it('başarılı yüklemeden sonra koruma anahtarı temizlenir', async () => {
    sessionStorage.setItem(CHUNK_RELOAD_KEY, '1')
    const mod = { default: () => null }
    const load = withReload(() => Promise.resolve(mod))

    await expect(load()).resolves.toBe(mod)

    expect(sessionStorage.getItem(CHUNK_RELOAD_KEY)).toBeNull()
  })

  it('hata → reload → yeniden yüklemede başarı → anahtar temizlenir; yeni hata yine reload hakkı kazanır', async () => {
    let kirik = true
    const load = withReload(() => (kirik ? Promise.reject(hata) : Promise.resolve({ default: () => null })))

    await expect(load()).rejects.toBe(hata)
    expect(reload).toHaveBeenCalledTimes(1)

    kirik = false
    await load()
    expect(sessionStorage.getItem(CHUNK_RELOAD_KEY)).toBeNull()

    kirik = true
    await expect(load()).rejects.toBe(hata)
    expect(reload).toHaveBeenCalledTimes(2)
  })
})
