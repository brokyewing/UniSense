import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CookieConsent from '../CookieConsent'
import AdRail from '../AdRail'
import { getAdConsent, AD_CONSENT_OPEN_EVENT } from '../../lib/ads'
import { setAdContentPath } from '../../lib/adContent'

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

let mqMatches = true
let mqListeners: Array<() => void> = []
function stubMatchMedia(matches: boolean) {
  mqMatches = matches
  mqListeners = []
  window.matchMedia = ((query: string) => ({
    get matches() { return mqMatches },
    media: query,
    addEventListener: (_t: string, l: () => void) => { mqListeners.push(l) },
    removeEventListener: (_t: string, l: () => void) => { mqListeners = mqListeners.filter((x) => x !== l) },
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia
}

const KEY = 'unisense_ad_consent'
const SCRIPT_SEL = 'script[src*="googlesyndication"]'
let reload: ReturnType<typeof vi.fn>

function addFakeScript() {
  const s = document.createElement('script')
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=x'
  document.head.appendChild(s)
}

const renderIt = (pathname = '/takvim') =>
  render(
    <MemoryRouter>
      <CookieConsent pathname={pathname} />
    </MemoryRouter>,
  )

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  stubMatchMedia(true)
  setAdContentPath(null)
})
afterEach(() => {
  document.cookie = 'baska=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/'
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  document.querySelectorAll(SCRIPT_SEL).forEach((s) => s.remove())
  delete window.adsbygoogle
  // @ts-expect-error jsdom'da matchMedia yok; stub'ı temizle
  delete window.matchMedia
})

describe('CookieConsent', () => {
  it('bayrak kapalıyken hiçbir şey render etmez', () => {
    const { container } = renderIt()
    expect(container.innerHTML).toBe('')
  })

  it('bayrak açık + karar yok + izinli rota + geniş → iki düğme görünür', () => {
    enableAds()
    renderIt()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Kabul et' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reddet' })).toBeTruthy()
  })

  it('izinsiz rota → bant yok', () => {
    enableAds()
    renderIt('/arama')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('dar ekran → bant yok', () => {
    enableAds()
    stubMatchMedia(false)
    renderIt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('"tercihleri aç" olayı dar ekranda ve izinsiz rotada da bandı gösterir', () => {
    enableAds()
    stubMatchMedia(false)
    renderIt('/arama')
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => { window.dispatchEvent(new Event(AD_CONSENT_OPEN_EVENT)) })
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('Reddet → denied yazılır, bant kaybolur', () => {
    enableAds()
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Reddet' }))
    expect(getAdConsent()).toBe('denied')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Kabul et → granted yazılır, bant kaybolur', () => {
    enableAds()
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Kabul et' }))
    expect(getAdConsent()).toBe('granted')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('karar zaten varsa bant görünmez', () => {
    enableAds()
    localStorage.setItem('unisense_ad_consent', JSON.stringify({ v: 1, status: 'denied', at: 1 }))
    renderIt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // (c) açma olayı reload ÇAĞIRMAZ; Reddet + betik yüklü → reload bir kez; Kabul et → reload yok
  it('(c) açma olayı → bant görünür, reload yok; Reddet + betik yüklü → reload bir kez', () => {
    enableAds()
    addFakeScript()
    stubMatchMedia(false)
    renderIt('/arama')
    act(() => { window.dispatchEvent(new Event(AD_CONSENT_OPEN_EVENT)) })
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(reload).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Reddet' }))
    expect(getAdConsent()).toBe('denied')
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('(c) Reddet + betik yok → reload yok', () => {
    enableAds()
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Reddet' }))
    expect(reload).not.toHaveBeenCalled()
  })

  it('(c) Kabul et + betik yüklü → reload yok', () => {
    enableAds()
    addFakeScript()
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Kabul et' }))
    expect(getAdConsent()).toBe('granted')
    expect(reload).not.toHaveBeenCalled()
  })

  // (d) matchMedia change ile dar → geniş geçişte bant belirir
  it('(d) matchMedia change: dar → geniş geçişte bant belirir', () => {
    enableAds()
    stubMatchMedia(false)
    renderIt()
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => {
      mqMatches = true
      mqListeners.forEach((l) => l())
    })
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  // (e) bozuk JSON → rıza yok sayılır (bant sorar, reklam yüklenmez)
  it('(e) bozuk JSON → rıza yok sayılır: bant görünür, betik yok', () => {
    enableAds()
    setAdContentPath('/takvim') // içerik sinyali: yalnız rıza mantığı ölçülsün
    localStorage.setItem(KEY, '{bozuk')
    render(
      <MemoryRouter>
        <CookieConsent pathname="/takvim" />
        <AdRail pathname="/takvim" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  // (f) setItem hata verirse bant kapanır, rıza granted sayılmaz, betik yüklenmez
  it('(f) setItem hata verirse bant kapanır ve betik yüklenmez', () => {
    enableAds()
    setAdContentPath('/takvim') // içerik sinyali: yalnız rıza mantığı ölçülsün
    const base = memoryStorage()
    vi.stubGlobal('localStorage', {
      ...base,
      setItem: () => { throw new Error('QuotaExceededError') },
    })
    render(
      <MemoryRouter>
        <CookieConsent pathname="/takvim" />
        <AdRail pathname="/takvim" />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Kabul et' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(getAdConsent()).toBeNull()
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('storage olayı ile rıza değişince bant kapanır', () => {
    enableAds()
    renderIt()
    expect(screen.getByRole('dialog')).toBeTruthy()
    act(() => {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, status: 'denied', at: 1 }))
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  // --- IE-023 ---
  it('başka sekmede seçim yapılınca bu sekmede zorla açılmış bant kapanır (forced sıfırlanır)', () => {
    enableAds()
    stubMatchMedia(false)
    renderIt('/arama') // zorla açılma dışında bant yok
    act(() => { window.dispatchEvent(new Event(AD_CONSENT_OPEN_EVENT)) })
    expect(screen.getByRole('dialog')).toBeTruthy()
    act(() => {
      localStorage.setItem(KEY, JSON.stringify({ v: 1, status: 'granted', at: 1 }))
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    // Rıza sonradan geri alınsa bile eski zorla-açma bayrağı bandı yeniden açmaz.
    act(() => {
      localStorage.removeItem(KEY)
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('başka sekmede rıza geri alınınca oturumluk kapatılmış bant yeniden görünür (dismissed sıfırlanır)', () => {
    enableAds()
    const base = memoryStorage()
    let failWrite = true
    vi.stubGlobal('localStorage', {
      ...base,
      setItem: (k: string, v: string) => { if (failWrite) throw new Error('Quota'); base.setItem(k, v) },
    })
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Kabul et' }))
    expect(screen.queryByRole('dialog')).toBeNull() // yazılamadı  oturumluk kapandı
    failWrite = false
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: KEY })) }) // depo boş = geri alma
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('Reddet Google reklam çerezlerini siler', () => {
    enableAds()
    document.cookie = '__gads=abc; path=/'
    document.cookie = '__gpi=def; path=/'
    document.cookie = 'baska=1; path=/'
    renderIt()
    fireEvent.click(screen.getByRole('button', { name: 'Reddet' }))
    expect(document.cookie).not.toContain('__gads')
    expect(document.cookie).not.toContain('__gpi')
    expect(document.cookie).toContain('baska=1')
  })

  it('düğmeler açık temada da yakalanan border-white/10 sınıfını kullanır (white/20 değil)', () => {
    enableAds()
    renderIt()
    const cls = screen.getByRole('button', { name: 'Reddet' }).className
    expect(cls).toContain('border-white/10')
    expect(cls).not.toContain('border-white/20')
  })

  // --- IE-025: telefonda rıza bandı ---
  it('dar ekran + yuva yapılandırılmış + izinli rota → bant görünür (iki düğme)', () => {
    enableAds()
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    stubMatchMedia(false)
    renderIt()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Kabul et' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reddet' })).toBeTruthy()
  })

  it('dar ekran + yuva yapılandırılmamış → bant yok', () => {
    enableAds()
    stubMatchMedia(false)
    renderIt()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('dar ekran + yuva yapılandırılmış ama izinsiz rota → bant yok', () => {
    enableAds()
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    stubMatchMedia(false)
    renderIt('/arama')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('yuva slotu dolu ama genel bayrak kapalı → bant yok', () => {
    vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
    vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    stubMatchMedia(false)
    const { container } = renderIt()
    expect(container.innerHTML).toBe('')
  })

  it('bant telefonda kompakt: tam ekran katman yok, düğmeler yan yana eş genişlikte', () => {
    enableAds()
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    stubMatchMedia(false)
    renderIt()
    const dialog = screen.getByRole('dialog')
    expect(dialog.className).toContain('bottom-0')
    expect(dialog.className).not.toMatch(/inset-0|h-screen|min-h-screen|inset-y/)
    expect(dialog.className).toContain('pointer-events-none') // sayfa arkada tıklanabilir kalır
    expect(screen.getByRole('button', { name: 'Kabul et' }).className).toContain('flex-1')
    expect(screen.getByRole('button', { name: 'Reddet' }).className).toContain('flex-1')
  })

  it('iki düğme aynı asgari genişlik sınıfını taşır', () => {
    enableAds()
    renderIt()
    const a = screen.getByRole('button', { name: 'Kabul et' }).className
    const b = screen.getByRole('button', { name: 'Reddet' }).className
    expect(a).toBe(b)
    expect(a).toContain('min-w-[6rem]')
  })})
