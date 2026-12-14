import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { StrictMode } from 'react'
import { render, act } from '@testing-library/react'
import AdRail from '../AdRail'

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

const SCRIPT_SEL = 'script[src*="googlesyndication"]'
const KEY = 'unisense_ad_consent'

function enableAds() {
  vi.stubEnv('VITE_ADS_ENABLED', 'true')
  vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
  vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
}

// Dinleyicileri gerçekten tetikleyebilen matchMedia stub'ı.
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

function setConsentRaw(status: 'granted' | 'denied') {
  localStorage.setItem(KEY, JSON.stringify({ v: 1, status, at: 1 }))
}
const grant = () => setConsentRaw('granted')

function addFakeScript() {
  const s = document.createElement('script')
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=x'
  document.head.appendChild(s)
}

let reload: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  reload = vi.fn()
  vi.stubGlobal('location', { ...window.location, reload })
  stubMatchMedia(true)
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  document.querySelectorAll(SCRIPT_SEL).forEach((s) => s.remove())
  delete window.adsbygoogle
  // @ts-expect-error jsdom'da matchMedia yok; stub'ı temizle
  delete window.matchMedia
})

describe('AdRail', () => {
  it('bayrak kapalı → null ve betik yok', () => {
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.innerHTML).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('rıza denied → betik yok', () => {
    enableAds()
    setConsentRaw('denied')
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('rıza yok → betik yok', () => {
    enableAds()
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('granted + izinli yol + geniş ekran → tek betik, kişiselleştirilmemiş, bir push', () => {
    enableAds()
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(document.querySelectorAll(SCRIPT_SEL).length).toBe(1)
    expect(window.adsbygoogle?.requestNonPersonalizedAds).toBe(1)
    expect(window.adsbygoogle?.length).toBe(1)
    expect(container.querySelector('ins.adsbygoogle')).not.toBeNull()
    expect(container.querySelector('aside[aria-label="Reklam"]')).not.toBeNull()
  })

  it('izinsiz yol (/arama) → betik yok', () => {
    enableAds()
    grant()
    render(<AdRail pathname="/arama" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('dar ekran → aside yok, betik yok', () => {
    enableAds()
    grant()
    stubMatchMedia(false)
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.querySelector('aside')).toBeNull()
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('matchMedia yoksa çökmez, betik yok', () => {
    enableAds()
    grant()
    // @ts-expect-error matchMedia'yı kaldır
    delete window.matchMedia
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('StrictMode çift effect: aynı <ins> için tek push', () => {
    enableAds()
    grant()
    render(
      <StrictMode>
        <AdRail pathname="/takvim" />
      </StrictMode>,
    )
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('aynı props ile yeniden render → ek push yok', () => {
    enableAds()
    grant()
    const { rerender } = render(<AdRail pathname="/takvim" />)
    rerender(<AdRail pathname="/takvim" />)
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('pathname değişince yeni <ins> için bir push daha', () => {
    enableAds()
    grant()
    const { rerender } = render(<AdRail pathname="/takvim" />)
    rerender(<AdRail pathname="/kariyer" />)
    expect(window.adsbygoogle?.length).toBe(2)
  })

  // (a) effect anında depolamadaki rıza yoksa/denied ise, yerel durum granted olsa bile betik eklenmez
  it('(a) bayat yerel granted: effect anında depolama denied → betik eklenmez', () => {
    enableAds()
    let reads = 0
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => {
        if (k !== KEY) return null
        reads += 1
        return reads === 1
          ? JSON.stringify({ v: 1, status: 'granted', at: 1 }) // mount'taki ilk okuma
          : JSON.stringify({ v: 1, status: 'denied', at: 2 }) // effect anındaki yeniden okuma
      },
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    })
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('(a) bayat yerel granted: depolama boş → betik eklenmez', () => {
    enableAds()
    let reads = 0
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => {
        if (k !== KEY) return null
        reads += 1
        return reads === 1 ? JSON.stringify({ v: 1, status: 'granted', at: 1 }) : null
      },
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    })
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  // (b) storage olayı: granted → denied
  it('(b) storage ile granted→denied, betik yok: <ins> kalkar, reload yok', () => {
    enableAds()
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    document.querySelector(SCRIPT_SEL)?.remove() // betik bu sekmede yok sayılsın
    expect(container.querySelector('ins')).not.toBeNull()
    act(() => {
      setConsentRaw('denied')
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(container.querySelector('ins')).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  it('(b) storage ile granted→denied, betik yüklü: reload çağrılır', () => {
    enableAds()
    grant()
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).not.toBeNull()
    act(() => {
      setConsentRaw('denied')
      window.dispatchEvent(new StorageEvent('storage', { key: KEY }))
    })
    expect(reload).toHaveBeenCalledTimes(1)
  })

  it('(b) ilgisiz anahtarlı storage olayı yok sayılır', () => {
    enableAds()
    grant()
    render(<AdRail pathname="/takvim" />)
    act(() => {
      setConsentRaw('denied')
      window.dispatchEvent(new StorageEvent('storage', { key: 'baska' }))
    })
    expect(reload).not.toHaveBeenCalled()
  })

  // (c) aynı sekmede rıza temizlenince reload yok, <ins> kalkar
  it('(c) aynı sekmede rıza temizlenince reload yok, <ins> kalkar', () => {
    enableAds()
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    addFakeScript()
    act(() => {
      localStorage.removeItem(KEY)
      window.dispatchEvent(new Event('unisense:ad-consent'))
    })
    expect(container.querySelector('ins')).toBeNull()
    expect(reload).not.toHaveBeenCalled()
  })

  // (d) matchMedia change ile dar→geniş geçişte reklam belirir
  it('(d) dar → geniş geçişte reklam belirir, geniş → dar kalkar', () => {
    enableAds()
    grant()
    stubMatchMedia(false)
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.querySelector('aside')).toBeNull()
    act(() => {
      mqMatches = true
      mqListeners.forEach((l) => l())
    })
    expect(container.querySelector('aside')).not.toBeNull()
    expect(document.querySelectorAll(SCRIPT_SEL).length).toBe(1)
    act(() => {
      mqMatches = false
      mqListeners.forEach((l) => l())
    })
    expect(container.querySelector('aside')).toBeNull()
  })

  // (e) bozuk JSON → rıza yok sayılır
  it('(e) bozuk JSON → rıza yok sayılır, betik yok', () => {
    enableAds()
    localStorage.setItem(KEY, '{bozuk')
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.innerHTML).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })
})
