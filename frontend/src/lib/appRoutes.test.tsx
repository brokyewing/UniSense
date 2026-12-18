import { describe, it, expect, vi } from 'vitest'
import { matchRoutes } from 'react-router-dom'

vi.mock('../components/three/LazyBackgroundScene', () => ({ default: () => null }))

import { appRoutes, PAGE_PATHS, LEGACY_ROUTES, preloadRoute } from './appRoutes'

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
