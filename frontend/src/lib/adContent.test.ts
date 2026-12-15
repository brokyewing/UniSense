import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { createElement as h, useLayoutEffect, type ReactElement } from 'react'
import { act, cleanup, render } from '@testing-library/react'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import {
  adContentListenerCount,
  adPushed,
  adServedAt,
  adServedByOther,
  getAdServed,
  requestAd,
  useAdContent,
  getAdContentPath,
  hasAdContent,
  normalizeAdPath,
  setAdContentPath,
} from './adContent'
import AdRail from '../components/AdRail'
import AdInline from '../components/AdInline'
import CookieConsent from '../components/CookieConsent'

// Node 26 global localStorage shadows jsdom; use an in-memory Storage in tests.
function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)) },
    removeItem: (k: string) => { m.delete(k) },
    clear: () => m.clear(),
    get length() { return m.size },
  }
}

function enableAds() {
  vi.stubEnv('VITE_ADS_ENABLED', 'true')
  vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
  vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
}

let nav: (to: string) => void = () => {}
function Probe({ ready }: { ready: boolean }) {
  useAdContent(ready)
  nav = useNavigate()
  return null
}
const tree = (ready: boolean, path = '/takvim'): ReactElement =>
  h(MemoryRouter, { initialEntries: [path] }, h(Probe, { ready }))
const mount = (ready: boolean, path = '/takvim') => render(tree(ready, path))
beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  setAdContentPath(null)
})
afterEach(() => {
  cleanup() // önce sök, sonra depoyu sıfırla (act uyarısı olmasın)
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  setAdContentPath(null)
  document.querySelectorAll('script[src*="googlesyndication"]').forEach((s) => s.remove())
  delete window.adsbygoogle
  // @ts-expect-error jsdom'da matchMedia yok
  delete window.matchMedia
})

describe('requestAd / ortak "yol ziyaretinde istendi" durumu (IE-025)', () => {
  const ins = () => document.createElement('ins')

  it('aynı yolda ikinci istek (ray + yuva toplamı) reddedilir; ek betik/push yok', () => {
    const a = ins()
    const b = ins()
    expect(requestAd('ca-pub-1', a, '/takvim', 'rail')).toBe(true)
    expect(requestAd('ca-pub-1', b, '/takvim/', 'inline')).toBe(false)
    expect(window.adsbygoogle?.length).toBe(1)
    expect(window.adsbygoogle?.requestNonPersonalizedAds).toBe(1)
    expect(document.querySelectorAll('script[src*="googlesyndication"]').length).toBe(1)
    expect(adPushed(a)).toBe(true)
    expect(adPushed(b)).toBe(false)
    expect(adServedAt('/takvim')).toBe(true)
    expect(adServedByOther(getAdServed(), '/takvim', 'inline')).toBe(true)
    expect(adServedByOther(getAdServed(), '/takvim', 'rail')).toBe(false)
  })

  it('içerik düşünce / başka yola geçince kayıt sıfırlanır; yeni ziyaret yeni istek alır', () => {
    setAdContentPath('/takvim')
    expect(requestAd('c', ins(), '/takvim', 'inline')).toBe(true)
    setAdContentPath('/kariyer')
    expect(adServedAt('/takvim')).toBe(false)
    expect(requestAd('c', ins(), '/kariyer', 'inline')).toBe(true)
    setAdContentPath(null)
    expect(getAdServed()).toBeNull()
    expect(requestAd('c', ins(), '/kariyer', 'rail')).toBe(true)
    expect(window.adsbygoogle?.length).toBe(3)
  })
})

describe('useAdContent: sinyal boyamadan önce (CLS, IE-025 Tur 2)', () => {
  it('sinyal layout effect aşamasında ayarlanır: sonraki kardeşin layout effect\'i yolu zaten görür', () => {
    enableAds()
    const seen: Array<string | null> = []
    function After() {
      useLayoutEffect(() => { seen.push(getAdContentPath()) })
      return null
    }
    render(h(MemoryRouter, { initialEntries: ['/takvim'] }, h(Probe, { ready: true }), h(After)))
    // Passive effect olsaydı bu commit'in layout aşamasında yol hâlâ null olurdu (içerik önce boyanır, yuva sonra eklenir).
    expect(seen[0]).toBe('/takvim')
  })

  it('AdRail OLMAYAN ağaçta: yuva, sayfa sinyalinin ayarlandığı layout aşamasında zaten abone (aynı commit\'te çizilir)', () => {
    enableAds()
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    localStorage.setItem('unisense_ad_consent', JSON.stringify({ v: 1, status: 'granted', at: 1 }))
    const subs: number[] = []
    function Page() {
      useAdContent(true)
      // Aynı bileşende useAdContent'ten SONRA bildirilen layout effect: sinyal ayarlandığı anda yuva abone mi?
      useLayoutEffect(() => { subs.push(adContentListenerCount()) })
      return h('div', null, h('p', null, 'icerik'), h(AdInline))
    }
    render(h(MemoryRouter, { initialEntries: ['/takvim'] }, h(Page)))
    // Pasif abonelikte (useSyncExternalStore) bu sayı 0 olurdu ve yuva ancak başka bir erken abone (AdRail)
    // senkron render tetiklerse aynı commit'te çizilirdi.
    expect(subs[0]).toBeGreaterThan(0)
    expect(document.querySelector('ins.adsbygoogle')).not.toBeNull()
  })
})

describe('normalizeAdPath / hasAdContent', () => {
  it('sondaki / toleranslı, kök korunur', () => {
    expect(normalizeAdPath('/takvim/')).toBe('/takvim')
    expect(normalizeAdPath('/')).toBe('/')
    expect(hasAdContent('/takvim/', '/takvim')).toBe(true)
    expect(hasAdContent('/kariyer', '/takvim')).toBe(false)
    expect(hasAdContent('/takvim', null)).toBe(false)
  })
})

describe('useAdContent (bayrak açık)', () => {
  beforeEach(enableAds)

  it('ready=false  sinyal yok; ready=true  güncel yol işaretlenir', () => {
    const { rerender } = mount(false)
    expect(getAdContentPath()).toBeNull()
    rerender(tree(true))
    expect(getAdContentPath()).toBe('/takvim')
  })

  it('sayfa kapanınca sinyal düşer', () => {
    const { unmount } = mount(true)
    expect(getAdContentPath()).toBe('/takvim')
    unmount()
    expect(getAdContentPath()).toBeNull()
  })

  it('yol değişince eski sinyal düşer, yeni yol işaretlenir', () => {
    mount(true)
    expect(getAdContentPath()).toBe('/takvim')
    act(() => nav('/kariyer'))
    expect(getAdContentPath()).toBe('/kariyer')
  })

  it('ready sonradan false olsa da (ör. filtre yeniden yüklemesi) aynı yol ziyaretinde sinyal kalır', () => {
    const { rerender } = mount(true, '/kariyer')
    expect(getAdContentPath()).toBe('/kariyer')
    rerender(tree(false, '/kariyer'))
    expect(getAdContentPath()).toBe('/kariyer')
  })
})

describe('bayrak kapalıyken iz yok', () => {
  it('useAdContent no-op; bileşenler DOM/çerez/depolama/ağ izi bırakmaz', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const store = memoryStorage()
    vi.stubGlobal('localStorage', store)
    const cookieBefore = document.cookie
    const scriptsBefore = document.querySelectorAll('script').length
    // Çerez YAZIMI sayılır (var olmayan çerezi silmek dizgiyi değiştirmez): setter casusu.
    const cookieWrites: string[] = []
    const desc = Object.getOwnPropertyDescriptor(document, 'cookie')
    Object.defineProperty(document, 'cookie', {
      configurable: true,
      get: () => cookieBefore,
      set: (v: string) => { cookieWrites.push(v) },
    })

    const { container } = render(
      h(MemoryRouter, { initialEntries: ['/takvim'] },
        h(Probe, { ready: true }),
        h(CookieConsent, { pathname: '/takvim' }),
        h(AdRail, { pathname: '/takvim' }),
      ),
    )

    expect(getAdContentPath()).toBeNull()
    expect(container.innerHTML).toBe('')
    expect(container.querySelector('ins, aside, [role="dialog"]')).toBeNull()
    if (desc) Object.defineProperty(document, 'cookie', desc)
    else delete (document as unknown as Record<string, unknown>).cookie
    expect(cookieWrites).toHaveLength(0)
    expect(document.cookie).toBe(cookieBefore)
    expect(store.length).toBe(0)
    expect(document.querySelectorAll('script').length).toBe(scriptsBefore)
    expect(document.querySelector('script[src*="googlesyndication"]')).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})