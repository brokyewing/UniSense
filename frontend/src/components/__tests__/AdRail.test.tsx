import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { StrictMode } from 'react'
import { render, act } from '@testing-library/react'
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import AdRail from '../AdRail'
import { setAdContentPath } from '../../lib/adContent'
import { setAdConsent, clearAdConsent } from '../../lib/ads'
import BolumDetay from '../../pages/BolumDetay'
import BolumVs from '../../pages/BolumVs'
import Universiteler from '../../pages/Universiteler'
import Takvim from '../../pages/Takvim'

// Sayfa testleri için: API çağrıları elle çözülür (A→B geçişinde veri sırası kontrol edilir).
const pending: Record<string, { res: (v: unknown) => void; rej: (e: unknown) => void }> = {}
vi.mock('../../lib/api', () => ({
  apiFetch: (url: string) => new Promise((res, rej) => { pending[url] = { res, rej } }),
}))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))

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
// grant(): rıza verildi + /takvim içeriği hazır (sayfa sinyali). Sinyalsiz senaryolar setConsentRaw kullanır.
const grant = () => {
  setConsentRaw('granted')
  setAdContentPath('/takvim')
}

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
  setAdContentPath(null)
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
    setAdContentPath('/takvim') // sinyal var: yalnız rıza engeller
    render(<AdRail pathname="/takvim" />)
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  it('rıza yok → betik yok', () => {
    enableAds()
    setAdContentPath('/takvim') // içerik sinyali: yalnız rıza mantığı ölçülsün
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
    act(() => setAdContentPath('/kariyer')) // yeni sayfa içeriği hazır
    rerender(<AdRail pathname="/kariyer" />)
    expect(window.adsbygoogle?.length).toBe(2)
  })

  // (a) effect anında depolamadaki rıza yoksa/denied ise, yerel durum granted olsa bile betik eklenmez
  it('(a) bayat yerel granted: effect anında depolama denied → betik eklenmez', () => {
    enableAds()
    setAdContentPath('/takvim') // içerik sinyali: yalnız rıza mantığı ölçülsün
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
    setAdContentPath('/takvim') // içerik sinyali: yalnız rıza mantığı ölçülsün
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

  // --- IE-023 ---
  it('içerik sinyali yok  reklam, betik ve push yok', () => {
    enableAds()
    setConsentRaw('granted') // rıza var, izinli yol, geniş ekran; yalnız sinyal yok
    const { container } = render(<AdRail pathname="/takvim" />)
    // IE-025 T3: uygun geniş ekranda sütun içerik gelmeden ayrılır (CLS) → boş yer tutucu olabilir; ama
    // etiket, <ins>, betik ve push yok. (Eski beklenti: innerHTML '' — yer tutucu nedeniyle değişti.)
    expect(container.querySelector('ins')).toBeNull()
    expect(container.querySelector('aside[aria-label="Reklam"]')).toBeNull()
    expect(container.textContent).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('sinyal sonradan gelince reklam istenir; başka yola geçince sinyal düşer', () => {
    enableAds()
    setConsentRaw('granted')
    const { container, rerender } = render(<AdRail pathname="/takvim" />)
    expect(container.querySelector('ins')).toBeNull()
    act(() => setAdContentPath('/takvim'))
    expect(container.querySelector('ins')).not.toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
    // başka yola geçildi, yeni sayfa henüz sinyal vermedi  reklam yok
    rerender(<AdRail pathname="/kariyer" />)
    expect(container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('sondaki / sinyal eşleşmesini bozmaz', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(<AdRail pathname="/takvim/" />)
    expect(container.querySelector('ins')).not.toBeNull()
  })

  it('<ins> data-tag-for-age-treatment="2" (TEEN) taşır', () => {
    enableAds()
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.querySelector('ins')?.getAttribute('data-tag-for-age-treatment')).toBe('2')
  })

  it('eşikte gidip gelme (geniş  dar  geniş)  aynı <ins>, aynı yol için tam 1 push', () => {
    enableAds()
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    const ins = container.querySelector('ins')
    for (const w of [false, true, false, true]) {
      act(() => {
        mqMatches = w
        mqListeners.forEach((l) => l())
      })
    }
    expect(container.querySelector('ins')).toBe(ins)
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('geniş ekran koşulu yalnız ilk isteği kapılar: dar başlayıp geniş olunca tek push', () => {
    enableAds()
    grant()
    stubMatchMedia(false)
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(window.adsbygoogle).toBeUndefined()
    act(() => {
      mqMatches = true
      mqListeners.forEach((l) => l())
    })
    act(() => {
      mqMatches = false
      mqListeners.forEach((l) => l())
    })
    expect(container.querySelector('ins')).not.toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('aynı yola dönüş dar ekranda yeni istek açmaz (kapı yeniden kapanır)', () => {
    enableAds()
    grant()
    const { container, rerender } = render(<AdRail pathname="/takvim" />)
    expect(window.adsbygoogle?.length).toBe(1)
    act(() => setAdContentPath('/kariyer'))
    rerender(<AdRail pathname="/kariyer" />)
    expect(window.adsbygoogle?.length).toBe(2)
    act(() => { mqMatches = false; mqListeners.forEach((l) => l()) })
    act(() => setAdContentPath('/takvim'))
    rerender(<AdRail pathname="/takvim" />)
    // dar ekranda ilk istek kapıda: <ins> da push da yok
    expect(container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle?.length).toBe(2)
  })

  it('geri alma  Kabul et  tam 1 push', () => {
    enableAds()
    setAdContentPath('/takvim')
    setConsentRaw('denied')
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.querySelector('ins')).toBeNull()
    act(() => { clearAdConsent() }) // "Çerez tercihleri": geri alma
    expect(container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
    act(() => { setAdConsent('granted') }) // bantta Kabul et
    expect(container.querySelector('ins')).not.toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
    expect(document.querySelectorAll(SCRIPT_SEL).length).toBe(1)
  })

  // --- IE-023 Tur 3: tek ziyaret = tek istek (<ins> başına değil, yol ziyareti başına) ---
  it('geniş ekran: istek → rıza geri alındı → Kabul: aynı yolda toplam 1 push; yeni yolda tam 1', () => {
    enableAds()
    grant()
    const { container, rerender } = render(<AdRail pathname="/takvim" />)
    expect(window.adsbygoogle?.length).toBe(1)
    act(() => { clearAdConsent() })
    expect(container.querySelector('ins')).toBeNull() // geri alınınca reklam kalkar
    act(() => { setAdConsent('granted') })
    expect(container.querySelector('ins')).toBeNull() // aynı ziyarette yeniden istenmez
    expect(window.adsbygoogle?.length).toBe(1)
    act(() => setAdContentPath('/kariyer'))
    rerender(<AdRail pathname="/kariyer" />)
    expect(container.querySelector('ins')).not.toBeNull()
    expect(window.adsbygoogle?.length).toBe(2)
  })

  it('dar ekran (ilk istekten sonra daraldı): geri alma → Kabul: ek push yok, gizli <ins> yok', () => {
    enableAds()
    grant()
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(window.adsbygoogle?.length).toBe(1)
    act(() => { mqMatches = false; mqListeners.forEach((l) => l()) })
    act(() => { clearAdConsent() })
    act(() => { setAdConsent('granted') })
    expect(container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('dar ekranda başlayan ziyarette rıza verilse de hiç push yok', () => {
    enableAds()
    setAdContentPath('/takvim')
    stubMatchMedia(false)
    const { container } = render(<AdRail pathname="/takvim" />)
    act(() => { setAdConsent('granted') })
    act(() => { clearAdConsent() })
    act(() => { setAdConsent('granted') })
    expect(container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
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
    // İstek yapıldıktan sonra daralma <ins>'i kaldırmaz (CSS gizler); yeniden push yok.
    act(() => {
      mqMatches = false
      mqListeners.forEach((l) => l())
    })
    expect(container.querySelector('aside')).not.toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
  })

  // (e) bozuk JSON → rıza yok sayılır
  it('(e) bozuk JSON → rıza yok sayılır, betik yok', () => {
    enableAds()
    setAdContentPath('/takvim') // içerik sinyali: yalnız rıza mantığı ölçülsün
    localStorage.setItem(KEY, '{bozuk')
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.innerHTML).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })

  // --- IE-025 Tur 3: sütun içerik gelmeden ayrılır (yatay CLS) ---
  const PH = '[data-ad-rail-placeholder]'

  it('uygun geniş ekranda sütun ilk render\'dan itibaren ayrılır: 160 px yer tutucu, etiket/<ins>/betik/push yok', () => {
    enableAds()
    setConsentRaw('granted') // içerik sinyali YOK
    const { container } = render(<AdRail pathname="/takvim" />)
    const ph = container.querySelector(PH) as HTMLElement
    expect(ph).not.toBeNull()
    expect(ph.style.width).toBe('160px')
    expect(ph.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelector('ins')).toBeNull()
    expect(container.textContent).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('içerik gelince AYNI <aside> öğesi kalır (yeniden oluşmaz, kayma yok); <ins> ve tek push o zaman', () => {
    enableAds()
    setConsentRaw('granted')
    const { container } = render(<AdRail pathname="/takvim" />)
    const aside = container.querySelector('aside')
    expect(container.querySelector(PH)).toBe(aside)
    act(() => setAdContentPath('/takvim'))
    expect(container.querySelector('aside')).toBe(aside)
    expect(container.querySelector(PH)).toBeNull()
    expect((aside as HTMLElement).style.width).toBe('160px')
    expect(container.querySelector('ins')).not.toBeNull()
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('içerik hiç hazır olmazsa (404/hata) yer tutucu boş kalır ve istek yapılmaz', () => {
    enableAds()
    setConsentRaw('granted')
    const { container, rerender } = render(<AdRail pathname="/ozet/yok" />)
    rerender(<AdRail pathname="/ozet/yok" />)
    expect(container.querySelector(PH)).not.toBeNull()
    expect(container.querySelector('ins')).toBeNull()
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('yer tutucu yok: rıza yok/denied, izinsiz yol, dar ekran, bayrak kapalı', () => {
    enableAds()
    const a = render(<AdRail pathname="/takvim" />) // rıza yok
    expect(a.container.querySelector(PH)).toBeNull()
    a.unmount()
    setConsentRaw('denied')
    const b = render(<AdRail pathname="/takvim" />)
    expect(b.container.querySelector(PH)).toBeNull()
    b.unmount()
    setConsentRaw('granted')
    const c = render(<AdRail pathname="/arama" />) // izinsiz yol
    expect(c.container.querySelector(PH)).toBeNull()
    c.unmount()
    stubMatchMedia(false) // dar ekran
    const d = render(<AdRail pathname="/takvim" />)
    expect(d.container.querySelector(PH)).toBeNull()
    d.unmount()
    vi.unstubAllEnvs() // bayrak kapalı
    stubMatchMedia(true)
    const e = render(<AdRail pathname="/takvim" />)
    expect(e.container.innerHTML).toBe('')
  })

  it('rıza geri alınınca yer tutucu da kalkar', () => {
    enableAds()
    setConsentRaw('granted')
    const { container } = render(<AdRail pathname="/takvim" />)
    expect(container.querySelector(PH)).not.toBeNull()
    act(() => { clearAdConsent() })
    expect(container.querySelector(PH)).toBeNull()
  })
})

// --- IE-023 Tur 2: param'a bağlı sayfalarda eski verinin reklam sinyali açmaması ---
describe('sayfa geçişi: reklam yalnız GÜNCEL param verisi gelince istenir', () => {
  const err404 = Object.assign(new Error('HTTP 404'), { status: 404 })
  let go: (to: string) => void = () => {}
  function Shell() {
    const loc = useLocation()
    go = useNavigate()
    return (
      <div>
        <AdRail pathname={loc.pathname} />
        <Outlet />
      </div>
    )
  }
  const cases = [
    {
      ad: 'BolumDetay',
      pattern: '/bolum/:slug',
      el: <BolumDetay />,
      a: ['/bolum/a', '/api/v1/bolum/a'],
      b: ['/bolum/b', '/api/v1/bolum/b'],
      data: { name: 'Bolum', programs: [], program_count: 0, content: '' },
    },
    {
      ad: 'BolumVs',
      pattern: '/bolum-karsilastir/:vsSlug',
      el: <BolumVs />,
      a: ['/bolum-karsilastir/a-vs-b', '/api/v1/bolum-karsilastir/a-vs-b'],
      b: ['/bolum-karsilastir/c-vs-d', '/api/v1/bolum-karsilastir/c-vs-d'],
      data: { a: { name: 'A', programs: [] }, b: { name: 'B', programs: [] }, data_yili: 2025 },
    },
    {
      ad: 'Universiteler',
      pattern: '/universiteler/:ilSlug',
      el: <Universiteler />,
      a: ['/universiteler/ankara', '/api/v1/universiteler/ankara'],
      b: ['/universiteler/izmir', '/api/v1/universiteler/izmir'],
      data: { city: 'ANKARA', universities: [], uni_count: 0, devlet_count: 0, vakif_count: 0, total_programs: 0 },
    },
  ]

  function setup(c: (typeof cases)[number]) {
    enableAds()
    setConsentRaw('granted')
    for (const k of Object.keys(pending)) delete pending[k]
    const r = render(
      <MemoryRouter initialEntries={[c.a[0]]}>
        <Routes>
          <Route element={<Shell />}>
            <Route path={c.pattern} element={c.el} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    return r
  }
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })

  for (const c of cases) {
    it(`${c.ad}: geçerli A → B (404): B için push 0`, async () => {
      const { container } = setup(c)
      await act(async () => { pending[c.a[1]].res(c.data) })
      expect(window.adsbygoogle?.length).toBe(1)
      act(() => go(c.b[0]))
      await flush()
      // B verisi gelmeden: eski veriyle reklam istenmez
      expect(container.querySelector('ins')).toBeNull()
      expect(window.adsbygoogle?.length).toBe(1)
      await act(async () => { pending[c.b[1]].rej(err404) })
      expect(container.querySelector('ins')).toBeNull()
      expect(window.adsbygoogle?.length).toBe(1)
    })

    it(`${c.ad}: geçerli A → geçerli B: B için tam 1 push, veri geldikten SONRA`, async () => {
      const { container } = setup(c)
      await act(async () => { pending[c.a[1]].res(c.data) })
      expect(window.adsbygoogle?.length).toBe(1)
      act(() => go(c.b[0]))
      await flush()
      expect(container.querySelector('ins')).toBeNull()
      expect(window.adsbygoogle?.length).toBe(1) // B verisi henüz yok
      await act(async () => { pending[c.b[1]].res(c.data) })
      expect(container.querySelector('ins')).not.toBeNull()
      expect(window.adsbygoogle?.length).toBe(2)
    })
  }

  it('Takvim: etkinlik listesi boşken push yok; etkinlik varken tam 1 push', async () => {
    enableAds()
    setConsentRaw('granted')
    for (const k of Object.keys(pending)) delete pending[k]
    const { container } = render(
      <MemoryRouter initialEntries={['/takvim']}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/takvim" element={<Takvim />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await act(async () => { pending['/api/v1/takvim'].res({ yaklasan: [] }) })
    expect(container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('Takvim: etkinlik varsa tam 1 push', async () => {
    enableAds()
    setConsentRaw('granted')
    for (const k of Object.keys(pending)) delete pending[k]
    const ev = { id: '1', sinav: 'YKS', tam_ad: 'YKS', tur: 'sinav', tarih: '2026-06-20', devam: false, aciklama: '', kaynak: '', tahmini: false, kalan_gun: 10 }
    render(
      <MemoryRouter initialEntries={['/takvim']}>
        <Routes>
          <Route element={<Shell />}>
            <Route path="/takvim" element={<Takvim />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    await act(async () => { pending['/api/v1/takvim'].res({ yaklasan: [ev] }) })
    expect(window.adsbygoogle?.length).toBe(1)
  })

  it('Universiteler hub: şehir listesi boşken push yok; doluyken tam 1 push', async () => {
    enableAds()
    setConsentRaw('granted')
    for (const k of Object.keys(pending)) delete pending[k]
    const mountHub = () =>
      render(
        <MemoryRouter initialEntries={['/universiteler']}>
          <Routes>
            <Route element={<Shell />}>
              <Route path="/universiteler" element={<Universiteler />} />
            </Route>
          </Routes>
        </MemoryRouter>,
      )
    const a = mountHub()
    await act(async () => { pending['/api/v1/universiteler'].res({ items: [], total_cities: 0 }) })
    expect(a.container.querySelector('ins')).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
    a.unmount()
    setAdContentPath(null)
    mountHub()
    await act(async () => {
      pending['/api/v1/universiteler'].res({ items: [{ city: 'ANKARA', slug: 'ankara', uni_count: 1, devlet_count: 1, vakif_count: 0, total_programs: 1 }] })
    })
    expect(window.adsbygoogle?.length).toBe(1)
  })
})