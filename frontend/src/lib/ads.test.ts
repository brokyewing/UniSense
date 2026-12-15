import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import {
  adsConfigured,
  inlineAdConfigured,
  isAdRoute,
  getAdConsent,
  setAdConsent,
  clearAdConsent,
  shouldShowAds,
  shouldAskConsent,
  AD_CONSENT_KEY,
  isWideViewport,
  adScriptLoaded,
  clearGoogleAdCookies,
  AD_AGE_TREATMENT,
} from './ads'
// Node 26 global localStorage shadows jsdom; use an in-memory Storage in tests.
function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)) },
    removeItem: (k: string) => { m.delete(k) },
    clear: () => m.clear(),
  }
}

function enableAds() {
  vi.stubEnv('VITE_ADS_ENABLED', 'true')
  vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
  vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
}

beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()) })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('adsConfigured', () => {
  it('env yoksa false', () => {
    vi.stubEnv('VITE_ADS_ENABLED', '')
    vi.stubEnv('VITE_ADSENSE_CLIENT', '')
    vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '')
    expect(adsConfigured()).toBe(false)
  })
  it('hepsi doluysa true', () => {
    enableAds()
    expect(adsConfigured()).toBe(true)
  })
  it('bayrak true değilse false', () => {
    enableAds()
    vi.stubEnv('VITE_ADS_ENABLED', 'false')
    expect(adsConfigured()).toBe(false)
  })
  it('client veya slot eksikse false', () => {
    enableAds()
    vi.stubEnv('VITE_ADSENSE_CLIENT', '')
    expect(adsConfigured()).toBe(false)
    enableAds()
    vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '')
    expect(adsConfigured()).toBe(false)
  })
})

describe('inlineAdConfigured (IE-025)', () => {
  it('adsConfigured doğru + yuva slotu dolu → true; adsConfigured anlamı değişmez', () => {
    enableAds()
    expect(adsConfigured()).toBe(true)
    expect(inlineAdConfigured()).toBe(false) // slot boş
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    expect(inlineAdConfigured()).toBe(true)
    expect(adsConfigured()).toBe(true)
  })
  it('yuva slotu dolu ama genel bayrak / client / ray slotu eksikse false', () => {
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    expect(inlineAdConfigured()).toBe(false)
    enableAds()
    vi.stubEnv('VITE_ADS_ENABLED', 'false')
    expect(inlineAdConfigured()).toBe(false)
    enableAds()
    vi.stubEnv('VITE_ADSENSE_CLIENT', '')
    expect(inlineAdConfigured()).toBe(false)
  })
})

describe('isAdRoute', () => {
  it.each([
    '/bolum/bilgisayar-muhendisligi',
    '/bolum/x',
    '/bolum/x/',
    '/ozet/matematik',
    '/universiteler',
    '/universiteler/',
    '/universiteler/ankara',
    '/bolum-karsilastir',
    '/bolum-karsilastir/bilgisayar-vs-yazilim',
    '/takvim',
    '/takvim/',
    '/kariyer',
  ])('olumlu: %s', (p) => expect(isAdRoute(p)).toBe(true))

  it.each([
    '/', '/bolum', '/bolum/', '/arama', '/tercih', '/hesap', '/lgs', '/tus', '/oneriler',
    '/pusula', '/giris', '/profil', '/planim', '/notlar', '/pano', '/konular', '/deneme',
    '/ozetler', '/siralama', '/karsilastir', '/gizlilik', '/kullanim-kosullari',
    '/bilinmeyen', '/bolum/x/y', '/takvim/x',
  ])('olumsuz: %s', (p) => expect(isAdRoute(p)).toBe(false))
})

describe('rıza', () => {
  it('yok → null', () => expect(getAdConsent()).toBeNull())
  it('yaz / oku / temizle', () => {
    setAdConsent('granted')
    expect(getAdConsent()).toBe('granted')
    const stored = JSON.parse(localStorage.getItem(AD_CONSENT_KEY) as string)
    expect(stored.v).toBe(1)
    expect(typeof stored.at).toBe('number')
    setAdConsent('denied')
    expect(getAdConsent()).toBe('denied')
    clearAdConsent()
    expect(getAdConsent()).toBeNull()
  })
  it('bozuk JSON, başka sürüm, geçersiz durum → null', () => {
    localStorage.setItem(AD_CONSENT_KEY, '{bozuk')
    expect(getAdConsent()).toBeNull()
    localStorage.setItem(AD_CONSENT_KEY, JSON.stringify({ v: 2, status: 'granted', at: 1 }))
    expect(getAdConsent()).toBeNull()
    localStorage.setItem(AD_CONSENT_KEY, JSON.stringify({ v: 1, status: 'maybe', at: 1 }))
    expect(getAdConsent()).toBeNull()
  })
  it('yazımda olay yayınlanır', () => {
    let n = 0
    const h = () => { n++ }
    window.addEventListener('unisense:ad-consent', h)
    setAdConsent('granted')
    clearAdConsent()
    window.removeEventListener('unisense:ad-consent', h)
    expect(n).toBe(2)
  })
})

describe('shouldShowAds / shouldAskConsent', () => {
  it('bayrak kapalıyken hep false', () => {
    expect(shouldShowAds({ pathname: '/takvim', consent: 'granted' })).toBe(false)
    expect(shouldAskConsent(null)).toBe(false)
  })
  it('bayrak açık doğruluk tablosu', () => {
    enableAds()
    expect(shouldShowAds({ pathname: '/takvim', consent: 'granted' })).toBe(true)
    expect(shouldShowAds({ pathname: '/takvim', consent: 'denied' })).toBe(false)
    expect(shouldShowAds({ pathname: '/takvim', consent: null })).toBe(false)
    expect(shouldShowAds({ pathname: '/arama', consent: 'granted' })).toBe(false)
    expect(shouldAskConsent(null)).toBe(true)
    expect(shouldAskConsent('granted')).toBe(false)
    expect(shouldAskConsent('denied')).toBe(false)
  })
})

describe('isWideViewport', () => {
  afterEach(() => {
    // @ts-expect-error matchMedia stub temizliği
    delete window.matchMedia
  })
  it('matchMedia yoksa false', () => {
    // @ts-expect-error matchMedia kaldır
    delete window.matchMedia
    expect(isWideViewport()).toBe(false)
  })
  it('eşleşiyorsa true, eşleşmiyorsa false', () => {
    window.matchMedia = ((q: string) => ({ matches: true, media: q })) as unknown as typeof window.matchMedia
    expect(isWideViewport()).toBe(true)
    window.matchMedia = ((q: string) => ({ matches: false, media: q })) as unknown as typeof window.matchMedia
    expect(isWideViewport()).toBe(false)
  })
})

describe('adScriptLoaded', () => {
  afterEach(() => {
    document.querySelectorAll('script[src*="googlesyndication"]').forEach((s) => s.remove())
  })
  it('betik yoksa false, varsa true', () => {
    expect(adScriptLoaded()).toBe(false)
    const s = document.createElement('script')
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=x'
    document.head.appendChild(s)
    expect(adScriptLoaded()).toBe(true)
  })
})
describe('setAdConsent dönüş değeri', () => {
  it('yazılabilirse true, setItem hata verirse false', () => {
    expect(setAdConsent('granted')).toBe(true)
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('x') }, removeItem: () => {}, clear: () => {} })
    expect(setAdConsent('granted')).toBe(false)
    expect(getAdConsent()).toBeNull()
  })
})


describe('AD_AGE_TREATMENT', () => {
  it('TEEN = "2" (tek sabit)', () => expect(AD_AGE_TREATMENT).toBe('2'))
})

describe('clearGoogleAdCookies', () => {
  const NAMES = ['__gads', '_gads', '__gpi', '__eoi']
  afterEach(() => {
    for (const n of [...NAMES, 'baska']) document.cookie = `${n}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`
  })

  it('dört Google reklam çerezini siler, başka çerezlere dokunmaz', () => {
    for (const n of NAMES) document.cookie = `${n}=x; path=/`
    document.cookie = 'baska=1; path=/'
    clearGoogleAdCookies()
    for (const n of NAMES) expect(document.cookie).not.toContain(n)
    expect(document.cookie).toContain('baska=1')
  })

  it('host ve üst alan adı için path=/ ile silme yazar; localhost için yalnız host', () => {
    const writes: string[] = []
    const desc = Object.getOwnPropertyDescriptor(document, 'cookie')
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: (v: string) => { writes.push(v) } })
    try {
      vi.stubGlobal('location', { hostname: 'www.unisense.com.tr' })
      clearGoogleAdCookies()
      expect(writes.some((w) => w.startsWith('__gads=;') && w.includes('domain=.unisense.com.tr') && w.includes('path=/'))).toBe(true)
      expect(writes.some((w) => w.startsWith('__gpi=;') && w.includes('domain=www.unisense.com.tr'))).toBe(true)
      expect(writes.some((w) => w.startsWith('__eoi=;') && !w.includes('domain='))).toBe(true)
      writes.length = 0
      vi.stubGlobal('location', { hostname: 'localhost' })
      clearGoogleAdCookies()
      expect(writes.length).toBeGreaterThan(0)
      expect(writes.every((w) => !/domain=\.localhost/.test(w))).toBe(true)
    } finally {
      if (desc) Object.defineProperty(document, 'cookie', desc)
      else delete (document as unknown as Record<string, unknown>).cookie
    }
  })

  it('rıza denied yazılınca ve geri alınınca çağrılır; granted çağırmaz', () => {
    document.cookie = '__gads=x; path=/'
    setAdConsent('granted')
    expect(document.cookie).toContain('__gads')
    setAdConsent('denied')
    expect(document.cookie).not.toContain('__gads')
    document.cookie = '__gpi=y; path=/'
    clearAdConsent()
    expect(document.cookie).not.toContain('__gpi')
  })
})