import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { StrictMode } from 'react'
import { render, act, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import BolumDetay from '../../pages/BolumDetay'
import BolumVs from '../../pages/BolumVs'
import Universiteler from '../../pages/Universiteler'
import Takvim from '../../pages/Takvim'
import Kariyer from '../../pages/Kariyer'
import AdInline from '../AdInline'
import AdRail from '../AdRail'
import { setAdContentPath } from '../../lib/adContent'
import { setAdConsent, clearAdConsent } from '../../lib/ads'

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

// Sayfa yerleşim testleri için: API çağrıları elle çözülür.
const pending: Record<string, { res: (v: unknown) => void; rej: (e: unknown) => void }> = {}
vi.mock('../../lib/api', () => ({
  apiFetch: (url: string) => new Promise((res, rej) => { pending[url] = { res, rej } }),
}))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))

const SCRIPT_SEL = 'script[src*="googlesyndication"]'
const KEY = 'unisense_ad_consent'

function enableAds(inline = true) {
  vi.stubEnv('VITE_ADS_ENABLED', 'true')
  vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
  vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
  if (inline) vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
}

// true = AD_VIEWPORT_QUERY eşleşir (ray görünür ekran); false = telefon/tablet/dar ya da kısa masaüstü.
let mqMatches = false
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
const setWide = (w: boolean) => act(() => { mqMatches = w; mqListeners.forEach((l) => l()) })

const setConsentRaw = (status: 'granted' | 'denied') =>
  localStorage.setItem(KEY, JSON.stringify({ v: 1, status, at: 1 }))

let go: (to: string) => void = () => {}
function Nav() {
  go = useNavigate()
  return null
}

const at = (path: string, ui = <AdInline />) => (
  <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
)
const pushes = () => window.adsbygoogle?.length
const inses = (c: HTMLElement) => c.querySelectorAll('ins.adsbygoogle')

beforeEach(() => {
  vi.stubGlobal('localStorage', memoryStorage())
  vi.stubGlobal('location', { ...window.location, reload: vi.fn() })
  stubMatchMedia(false)
  setAdContentPath(null)
})

afterEach(() => {
  // Önce bileşenleri sök (RTL cleanup), SONRA depoyu sıfırla: aksi halde bağlı bileşenler act dışında güncellenir (uyarı).
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  setAdContentPath(null)
  document.querySelectorAll(SCRIPT_SEL).forEach((s) => s.remove())
  delete window.adsbygoogle
  // @ts-expect-error jsdom'da matchMedia yok; stub'ı temizle
  delete window.matchMedia
})

describe('AdInline: koşullar', () => {
  it('bayrak kapalı → hiçbir iz yok: DOM, betik, çerez yazımı, depolama yazımı, fetch', () => {
    // slot dolu olsa bile VITE_ADS_ENABLED kapalıysa hiçbir şey olmaz
    vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
    vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const cookieSet = vi.fn()
    Object.defineProperty(document, 'cookie', { configurable: true, get: () => '', set: cookieSet })
    const setItem = vi.spyOn(localStorage, 'setItem')
    const removeItem = vi.spyOn(localStorage, 'removeItem')
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    try {
      const { container } = render(at('/takvim'))
      expect(container.innerHTML).toBe('')
      expect(document.querySelector(SCRIPT_SEL)).toBeNull()
      expect(window.adsbygoogle).toBeUndefined()
      expect(cookieSet).not.toHaveBeenCalled()
      expect(setItem).not.toHaveBeenCalled()
      expect(removeItem).not.toHaveBeenCalled()
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      delete (document as unknown as Record<string, unknown>).cookie // örnek üzerindeki casusu kaldır
    }
  })

  it('bayrak kapalı → AdInline ve AdRail dinleyici, matchMedia ve içerik aboneliği kaydetmez', () => {
    vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
    vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
    vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
    const add = vi.spyOn(window, 'addEventListener')
    const mm = vi.fn(window.matchMedia)
    window.matchMedia = mm as unknown as typeof window.matchMedia
    const { container } = render(at('/takvim', <><AdRail pathname="/takvim" /><AdInline /></>))
    expect(container.innerHTML).toBe('')
    expect(add).not.toHaveBeenCalled()
    expect(mm).not.toHaveBeenCalled()
  })

  it('genel bayrak açık ama VITE_ADSENSE_SLOT_INLINE boş → yuva yok', () => {
    enableAds(false)
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(at('/takvim'))
    expect(container.innerHTML).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('rıza yok / denied → yuva ve betik yok', () => {
    enableAds()
    setAdContentPath('/takvim')
    const a = render(at('/takvim'))
    expect(a.container.innerHTML).toBe('')
    a.unmount()
    setConsentRaw('denied')
    const b = render(at('/takvim'))
    expect(b.container.innerHTML).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('içerik sinyali yok → yuva, betik ve push yok', () => {
    enableAds()
    setConsentRaw('granted')
    const { container } = render(at('/takvim'))
    expect(container.innerHTML).toBe('')
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('izinsiz yol (/arama) → yuva yok', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/arama')
    const { container } = render(at('/arama'))
    expect(container.innerHTML).toBe('')
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('sinyal başka yol için ise (bayat) → yuva yok', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/kariyer')
    const { container } = render(at('/takvim'))
    expect(container.innerHTML).toBe('')
    expect(window.adsbygoogle).toBeUndefined()
  })
})

describe('AdInline: istek ve görünüm', () => {
  it('dar ekran + hepsi tamam → tek <ins>, tek betik, kişiselleştirilmemiş, bir push', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(at('/takvim'))
    expect(document.querySelectorAll(SCRIPT_SEL).length).toBe(1)
    expect(window.adsbygoogle?.requestNonPersonalizedAds).toBe(1)
    expect(pushes()).toBe(1)
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(ins.getAttribute('data-ad-client')).toBe('ca-pub-123')
    expect(ins.getAttribute('data-ad-slot')).toBe('789')
    expect(ins.getAttribute('data-ad-format')).toBe('auto')
    expect(ins.getAttribute('data-full-width-responsive')).toBe('true')
    expect(ins.getAttribute('data-tag-for-age-treatment')).toBe('2')
    expect((ins as HTMLElement).style.display).toBe('block')
    // CLS: ayrılmış yükseklik, "Reklam" etiketi, yapışkan değil
    const wrap = container.querySelector('aside[aria-label="Reklam"]')!
    expect(wrap.textContent).toContain('Reklam')
    expect((wrap.querySelector('div[style]') as HTMLElement).style.minHeight).toBe('280px')
    expect(container.innerHTML).not.toMatch(/sticky|fixed/)
  })

  it('geniş (ray görünür) ekran → yuva yok, push yok', () => {
    enableAds()
    stubMatchMedia(true)
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(at('/takvim'))
    expect(container.innerHTML).toBe('')
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('görünürlük JS ile belirlenir: wrapper CSS kırılım ile gizlenmez (hidden / 2xl:hidden yok)', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(at('/takvim'))
    expect(container.innerHTML).not.toMatch(/\bhidden\b|2xl:hidden|display:\s*none/)
  })

  it('gizli öğeye push yok: push anında <ins> ve tüm atalarında gizleyen sınıf/stil yok', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const seen: string[] = []
    const q = [] as unknown as NonNullable<Window['adsbygoogle']>
    q.push = (() => {
      document.querySelectorAll('ins.adsbygoogle').forEach((ins) => {
        for (let el: Element | null = ins; el; el = el.parentElement) {
          const cls = el.getAttribute('class') ?? ''
          const st = (el as HTMLElement).style?.display
          if (/(^|\s)(2xl:)?hidden(\s|$)/.test(cls) || st === 'none') seen.push(el.tagName + '.' + cls)
        }
      })
      return 1
    }) as typeof q.push
    window.adsbygoogle = q
    render(at('/takvim'))
    expect(document.querySelectorAll('ins.adsbygoogle').length).toBe(1)
    expect(seen).toEqual([])
  })

  it('query eşleşmezken (ör. 1536 px geniş ama kısa ekran) ray ile birlikte: tek yuva, ray yok', () => {
    enableAds()
    stubMatchMedia(false) // (min-width:1536 and min-height:760) kısa yükseklikte false
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(at('/takvim', <><AdRail pathname="/takvim" /><AdInline /></>))
    expect(container.querySelectorAll('aside[aria-label="Reklam"]').length).toBe(1)
    expect(container.querySelector('aside.hidden')).toBeNull() // ray değil, yuva
    expect(inses(container).length).toBe(1)
    expect(pushes()).toBe(1)
  })

  it('StrictMode çift effect: tek push', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    render(<StrictMode>{at('/takvim')}</StrictMode>)
    expect(pushes()).toBe(1)
  })

  it('aynı props ile yeniden render → ek push yok', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { rerender } = render(at('/takvim'))
    rerender(at('/takvim'))
    expect(pushes()).toBe(1)
  })

  it('sinyal sonradan gelince istenir; yol değişince sinyal düşer', () => {
    enableAds()
    setConsentRaw('granted')
    const { container } = render(at('/takvim'))
    expect(inses(container).length).toBe(0)
    act(() => setAdContentPath('/takvim'))
    expect(inses(container).length).toBe(1)
    expect(pushes()).toBe(1)
    act(() => setAdContentPath(null))
    expect(inses(container).length).toBe(0)
  })
})

describe('AdInline: ray + yuva toplamı yol başına en fazla 1 istek', () => {
  const both = (path: string) => at(path, <><AdRail pathname={path} /><AdInline /></>)
  function Both() {
    const { pathname } = useLocation()
    return <><AdRail pathname={pathname} /><AdInline /></>
  }

  it('dar ekranda yalnız yuva, geniş ekranda yalnız ray (ikisi birden asla), her biri 1 push', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const n = render(both('/takvim'))
    expect(inses(n.container).length).toBe(1)
    expect(n.container.querySelector('aside.hidden')).toBeNull()
    expect(pushes()).toBe(1)
    n.unmount()

    delete window.adsbygoogle
    setAdContentPath(null)
    stubMatchMedia(true)
    setAdContentPath('/takvim')
    const w = render(both('/takvim'))
    expect(inses(w.container).length).toBe(1)
    expect(w.container.querySelector('aside.hidden')).not.toBeNull() // ray
    expect(pushes()).toBe(1)
  })

  it('yuva istek yaptıktan sonra ekran genişleyince ray ek istek açmaz ve ikinci <ins> çıkmaz', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(both('/takvim'))
    expect(pushes()).toBe(1)
    setWide(true)
    expect(inses(container).length).toBe(1)
    expect(container.querySelector('aside.hidden')).toBeNull() // ray hâlâ yok
    expect(pushes()).toBe(1)
  })

  it('ray istek yaptıktan sonra ekran daralınca yuva çıkmaz', () => {
    enableAds()
    stubMatchMedia(true)
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(both('/takvim'))
    expect(pushes()).toBe(1)
    setWide(false)
    expect(inses(container).length).toBe(1) // ray'ın <ins>'i kalır; yuva eklenmez
    expect(container.querySelector('aside.hidden')).not.toBeNull()
    expect(pushes()).toBe(1)
  })

  it('geniş başlayıp ilk istek öncesi daralırsa yuva tek istek yapar', () => {
    enableAds()
    stubMatchMedia(true)
    setConsentRaw('granted')
    const { container } = render(both('/takvim')) // sinyal yok: kimse istemedi
    setWide(false)
    act(() => setAdContentPath('/takvim'))
    expect(inses(container).length).toBe(1)
    expect(pushes()).toBe(1)
  })

  it('yeni yol ziyareti yeni istek: /takvim → /kariyer toplam 2 push', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(
      <MemoryRouter initialEntries={['/takvim']}>
        <Nav />
        <Both />
      </MemoryRouter>,
    )
    expect(pushes()).toBe(1)
    act(() => { setAdContentPath('/kariyer'); go('/kariyer') })
    expect(inses(container).length).toBe(1)
    expect(pushes()).toBe(2)
  })
})

describe('AdInline: boyut ve rıza değişimi', () => {
  it('boyut gidip gelince (dar → geniş → dar → geniş) aynı <ins>, tek push, yeniden istek yok', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(at('/takvim'))
    const ins = container.querySelector('ins')
    for (const w of [true, false, true, false]) setWide(w)
    expect(container.querySelector('ins')).toBe(ins)
    expect(pushes()).toBe(1)
  })

  it('rıza geri alınınca yuva kalkar; yeniden verilince aynı yolda yeni istek yok; yeni yolda 1', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const { container } = render(
      <MemoryRouter initialEntries={['/takvim']}>
        <Nav />
        <AdInline />
      </MemoryRouter>,
    )
    expect(pushes()).toBe(1)
    act(() => { clearAdConsent() })
    expect(inses(container).length).toBe(0)
    act(() => { setAdConsent('granted') })
    expect(inses(container).length).toBe(0)
    expect(pushes()).toBe(1)
    expect(document.querySelectorAll(SCRIPT_SEL).length).toBe(1)
    act(() => { setAdContentPath('/kariyer'); go('/kariyer') })
    expect(inses(container).length).toBe(1)
    expect(pushes()).toBe(2)
  })

  it('yuva yeniden bağlanınca (ör. sekme değişimi) aynı ziyarette istek yapmaz, boş <ins> kalmaz', () => {
    enableAds()
    setConsentRaw('granted')
    setAdContentPath('/takvim')
    const a = render(at('/takvim'))
    expect(pushes()).toBe(1)
    a.unmount() // ör. sekme değişimi: yuva sökülür, içerik sinyali sürer
    const b = render(at('/takvim'))
    expect(inses(b.container).length).toBe(0)
    expect(pushes()).toBe(1)
  })

  it('rıza bayat: depolama istek anında denied ise push yok', () => {
    enableAds()
    setAdContentPath('/takvim')
    let reads = 0
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => {
        if (k !== KEY) return null
        reads += 1
        return JSON.stringify({ v: 1, status: reads === 1 ? 'granted' : 'denied', at: reads })
      },
      setItem: () => {},
      removeItem: () => {},
      clear: () => {},
    })
    render(at('/takvim'))
    expect(window.adsbygoogle).toBeUndefined()
    expect(document.querySelector(SCRIPT_SEL)).toBeNull()
  })
})

// --- Sayfa yerleşimi: her sayfada en fazla 1 <ins>, ilk ana içerik bloğundan SONRA ---
describe('AdInline: sayfa yerleşimi (dar ekran)', () => {
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
  const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)

  function mount(path: string, pattern: string, el: React.ReactElement) {
    enableAds()
    setConsentRaw('granted')
    for (const k of Object.keys(pending)) delete pending[k]
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path={pattern} element={el} /></Routes>
      </MemoryRouter>,
    )
  }

  const ev = (id: string) => ({ id, sinav: 'YKS', tam_ad: `Etkinlik ${id}`, tur: 'sinav', tarih: '2026-06-20', devam: false, aciklama: '', kaynak: '', tahmini: false, kalan_gun: 10 })

  it('Takvim: 14. etkinlikten sonra, 15.den önce, tek <ins>', async () => {
    const { container, getByText } = mount('/takvim', '/takvim', <Takvim />)
    await act(async () => { pending['/api/v1/takvim'].res({ yaklasan: Array.from({ length: 16 }, (_, i) => ev(String(i + 1))) }) })
    await flush()
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(follows(getByText('Etkinlik 14'), ins)).toBe(true)
    expect(follows(ins, getByText('Etkinlik 15'))).toBe(true)
    expect(pushes()).toBe(1)
  })

  it('Takvim: liste kısaysa son etkinlikten sonra', async () => {
    const { container, getByText } = mount('/takvim', '/takvim', <Takvim />)
    await act(async () => { pending['/api/v1/takvim'].res({ yaklasan: [ev('1'), ev('2')] }) })
    await flush()
    expect(inses(container).length).toBe(1)
    expect(follows(getByText('Etkinlik 2'), container.querySelector('ins')!)).toBe(true)
  })

  it('BolumDetay: 12 programda yuva 8. satırdan sonra, 9.dan önce; tablo bölünür', async () => {
    const programs = Array.from({ length: 12 }, (_, i) => ({
      department_code: `d${i + 1}`, university_name: `Uni ${i + 1}`, city: 'Ankara', base_score: 400, base_rank: 1000, quota: 10,
    }))
    const { container, getByText } = mount('/bolum/a', '/bolum/:slug', <BolumDetay />)
    await act(async () => {
      pending['/api/v1/bolum/a'].res({ name: 'Bolum', programs, program_count: 12, content: '' })
    })
    await flush()
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(follows(getByText('Uni 8'), ins)).toBe(true)
    expect(follows(ins, getByText('Uni 9'))).toBe(true)
    expect(container.querySelectorAll('table').length).toBe(2)
  })

  it('BolumDetay: yuva yapılandırılmamışsa tablo bölünmez (DOM aynen)', async () => {
    enableAds(false)
    const programs = Array.from({ length: 12 }, (_, i) => ({
      department_code: `d${i + 1}`, university_name: `Uni ${i + 1}`, city: 'Ankara', base_score: 400, base_rank: 1000, quota: 10,
    }))
    const { container } = render(
      <MemoryRouter initialEntries={['/bolum/a']}>
        <Routes><Route path="/bolum/:slug" element={<BolumDetay />} /></Routes>
      </MemoryRouter>,
    )
    await act(async () => {
      pending['/api/v1/bolum/a'].res({ name: 'Bolum', programs, program_count: 12, content: '' })
    })
    await flush()
    expect(container.querySelectorAll('table').length).toBe(1)
    expect(container.querySelectorAll('tbody tr').length).toBe(12)
    expect(inses(container).length).toBe(0)
  })

  it('Takvim: etkinlik yok → yuva yok', async () => {
    const { container } = mount('/takvim', '/takvim', <Takvim />)
    await act(async () => { pending['/api/v1/takvim'].res({ yaklasan: [] }) })
    expect(inses(container).length).toBe(0)
    expect(window.adsbygoogle).toBeUndefined()
  })

  it('BolumDetay: taban puan tablosundan sonra, tek <ins>', async () => {
    const { container } = mount('/bolum/a', '/bolum/:slug', <BolumDetay />)
    await act(async () => {
      pending['/api/v1/bolum/a'].res({ name: 'Bolum', programs: [], program_count: 0, content: '' })
    })
    await flush()
    expect(inses(container).length).toBe(1)
    expect(follows(container.querySelector('table')!, container.querySelector('ins')!)).toBe(true)
    expect(pushes()).toBe(1)
  })

  it('BolumVs detay: iki bölüm özet kartlarından sonra, tek <ins>', async () => {
    const { container } = mount('/bolum-karsilastir/a-vs-b', '/bolum-karsilastir/:vsSlug', <BolumVs />)
    await act(async () => {
      pending['/api/v1/bolum-karsilastir/a-vs-b'].res({ a: { name: 'A', slug: 'a', programs: [] }, b: { name: 'B', slug: 'b', programs: [] }, data_yili: 2025 })
    })
    await flush()
    expect(inses(container).length).toBe(1)
    expect(follows(container.querySelector('table')!, container.querySelector('ins')!)).toBe(true)
    expect(pushes()).toBe(1)
  })

  it('BolumVs hub: tek <ins>', async () => {
    const { container } = mount('/bolum-karsilastir', '/bolum-karsilastir', <BolumVs />)
    await act(async () => {
      pending['/api/v1/bolum-karsilastir'].res({ items: [{ vs_slug: 'a-vs-b', slug_a: 'a', slug_b: 'b', name_a: 'A', name_b: 'B' }] })
      pending['/api/v1/bolumler'].res({ items: [] })
    })
    await flush()
    expect(inses(container).length).toBe(1)
    expect(pushes()).toBe(1)
  })

  it('Universiteler il: 11. üniversiteden sonra, 12.den önce; yuva ızgarada col-span-full öğe', async () => {
    const { container, getByText } = mount('/universiteler/ankara', '/universiteler/:ilSlug', <Universiteler />)
    await act(async () => { pending['/api/v1/universiteler/ankara'].res(cityData(13)) })
    await flush()
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(follows(getByText('Uni 11'), ins)).toBe(true)
    expect(follows(ins, getByText('Uni 12'))).toBe(true)
    const aside = ins.closest('aside')!
    expect(aside.className).toContain('col-span-full')
    expect(aside.parentElement!.className).toContain('grid') // aynı ızgaranın çocuğu: ızgara bölünmedi
    expect(container.querySelectorAll('div.lg\\:grid-cols-3').length).toBe(1)
    expect(pushes()).toBe(1)
  })

  it('Universiteler hub: 14. şehirden sonra, 15.den önce; tek ızgara', async () => {
    const { container, getByText } = mount('/universiteler', '/universiteler', <Universiteler />)
    await act(async () => { pending['/api/v1/universiteler'].res(hubData(16)) })
    await flush()
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(follows(getByText('Adana14'), ins)).toBe(true)
    expect(follows(ins, getByText('Adana15'))).toBe(true)
    expect(container.querySelectorAll('div.lg\\:grid-cols-3').length).toBe(1)
    expect(pushes()).toBe(1)
  })

  it('Kariyer: 6. ilandan sonra, 7.den önce; ızgara bölünmez, filtre panelinin dışında', async () => {
    const { container, getByText } = mount('/kariyer', '/kariyer', <Kariyer />)
    await resolveKariyer(8)
    await flush()
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(follows(getByText('Ilan 6'), ins)).toBe(true)
    expect(follows(ins, getByText('Ilan 7'))).toBe(true)
    expect(container.querySelectorAll('div.md\\:grid-cols-2').length).toBe(1)
    expect(ins.closest('aside')!.parentElement!.className).toContain('md:grid-cols-2')
    expect(pushes()).toBe(1)
  })

  it('Kariyer: farklı ilan döndüren filtre sonrası yuva AYNI öğe olarak kalır, görünür, push 1 (yeniden bağlanmaz)', async () => {
    enableAds()
    setConsentRaw('granted')
    for (const k of Object.keys(pending)) delete pending[k]
    const r = render(
      <MemoryRouter initialEntries={['/kariyer']}>
        <Nav />
        <Routes><Route path="/kariyer" element={<Kariyer />} /></Routes>
      </MemoryRouter>,
    )
    await resolveKariyer(8, 'a')
    await flush()
    const ins = r.container.querySelector('ins')!
    expect(ins).not.toBeNull()
    expect(pushes()).toBe(1)
    for (const k of Object.keys(pending)) delete pending[k]
    act(() => go('/kariyer?q=x')) // filtre değişti → farklı ilanlar
    await resolveKariyer(7, 'b')
    await flush()
    expect(r.container.textContent).toContain('Ilan 7')
    expect(r.container.querySelectorAll('ins.adsbygoogle').length).toBe(1)
    expect(r.container.querySelector('ins')).toBe(ins) // yeniden bağlanmadı
    expect(r.container.querySelector('aside[aria-label="Reklam"]')).not.toBeNull()
    expect(pushes()).toBe(1)
  })

  it('Universiteler il: Devlet/Vakıf sekmesi değişince yuva AYNI öğe olarak kalır, görünür, push 1', async () => {
    const data = cityData(13)
    data.universities = data.universities.map((u: any, i: number) => ({ ...u, type: i < 10 ? 'DEVLET' : 'VAKIF' }))
    const { container, getByText } = mount('/universiteler/ankara', '/universiteler/:ilSlug', <Universiteler />)
    await act(async () => { pending['/api/v1/universiteler/ankara'].res(data) })
    await flush()
    const ins = container.querySelector('ins')!
    expect(ins).not.toBeNull()
    expect(pushes()).toBe(1)
    for (const label of ['Vakıf', 'Devlet', 'Tümü']) {
      act(() => { getByText(label, { selector: 'button' }).click() })
      expect(container.querySelector('ins')).toBe(ins)
      expect(container.querySelectorAll('ins.adsbygoogle').length).toBe(1)
    }
    expect(container.querySelector('aside[aria-label="Reklam"]')).not.toBeNull()
    expect(pushes()).toBe(1)
  })

  it('BolumVs hub: 14. karttan sonra, 15.den önce; tek ızgara', async () => {
    const { container, getByText } = mount('/bolum-karsilastir', '/bolum-karsilastir', <BolumVs />)
    await act(async () => {
      pending['/api/v1/bolum-karsilastir'].res(pairData(16))
      pending['/api/v1/bolumler'].res({ items: [] })
    })
    await flush()
    expect(inses(container).length).toBe(1)
    const ins = container.querySelector('ins')!
    expect(follows(getByText(/A14 /), ins)).toBe(true)
    expect(follows(ins, getByText(/A15 /))).toBe(true)
    expect(pushes()).toBe(1)
  })
})

// --- IE-025 T3: yuva görünmüyorken sayfa DOM'u reklamsız tabanla aynı (bölme yok) ---
const cityData = (n: number) => ({
  city: 'ANKARA', uni_count: n, devlet_count: n, vakif_count: 0, total_programs: n,
  universities: Array.from({ length: n }, (_, i) => ({ code: `u${i + 1}`, name: `Uni ${i + 1}`, type: 'DEVLET', department_count: 1 })),
})
const hubData = (n: number) => ({
  items: Array.from({ length: n }, (_, i) => ({ city: `ADANA${i + 1}`, slug: `s${i + 1}`, uni_count: 1, devlet_count: 1, vakif_count: 0, program_count: 1 })),
})
const pairData = (n: number) => ({
  items: Array.from({ length: n }, (_, i) => ({ vs_slug: `a${i + 1}-vs-b${i + 1}`, slug_a: `a${i + 1}`, slug_b: `b${i + 1}`, name_a: `A${i + 1}`, name_b: `B${i + 1}` })),
})
const progData = (n: number) => ({
  name: 'Bolum', program_count: n, content: '',
  programs: Array.from({ length: n }, (_, i) => ({ department_code: `d${i + 1}`, university_name: `Uni ${i + 1}`, city: 'Ankara', base_score: 400, base_rank: 1000, quota: 10 })),
})
async function resolveKariyer(n: number, tag = 'i') {
  const ilanlar = Array.from({ length: n }, (_, i) => ({ id: `${tag}${i + 1}`, baslik: `Ilan ${i + 1}`, kurum: 'K', url: 'https://x.test/' }))
  await waitFor(() => expect(Object.keys(pending).some((k) => k.startsWith('/api/v1/kariyer/bolumler'))).toBe(true))
  const by = (p: string) => Object.keys(pending).find((k) => k.startsWith(p))!
  await act(async () => {
    pending[by('/api/v1/kariyer/ilanlar')].res({ ilanlar, toplam: n })
    pending['/api/v1/kariyer/filtreler'].res({})
    pending[by('/api/v1/kariyer/kaynaklar')].res({ kaynaklar: [] })
    pending['/api/v1/kariyer/meta'].res(null)
    pending['/api/v1/kariyer/bolumler'].res({ bolumler: [] })
  })
}

describe('AdInline: yuva görünmüyorken sayfalar reklamsız tabanla aynı (bölme yok)', () => {
  const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve() })
  type Page = { name: string; path: string; pattern: string; el: React.ReactElement; load: () => Promise<void>; count: (c: HTMLElement) => number[] }
  const pages: Page[] = [
    {
      name: 'BolumDetay', path: '/bolum/a', pattern: '/bolum/:slug', el: <BolumDetay />,
      load: async () => { await act(async () => { pending['/api/v1/bolum/a'].res(progData(12)) }) },
      count: (c) => [c.querySelectorAll('table').length, c.querySelectorAll('tbody tr').length],
    },
    {
      name: 'Universiteler il', path: '/universiteler/ankara', pattern: '/universiteler/:ilSlug', el: <Universiteler />,
      load: async () => { await act(async () => { pending['/api/v1/universiteler/ankara'].res(cityData(13)) }) },
      count: (c) => { const g = c.querySelector('div.lg\\:grid-cols-3')!; return [c.querySelectorAll('div.lg\\:grid-cols-3').length, g.children.length] },
    },
    {
      name: 'Universiteler hub', path: '/universiteler', pattern: '/universiteler', el: <Universiteler />,
      load: async () => { await act(async () => { pending['/api/v1/universiteler'].res(hubData(16)) }) },
      count: (c) => { const g = c.querySelector('div.lg\\:grid-cols-3')!; return [c.querySelectorAll('div.lg\\:grid-cols-3').length, g.children.length] },
    },
    {
      name: 'BolumVs hub', path: '/bolum-karsilastir', pattern: '/bolum-karsilastir', el: <BolumVs />,
      load: async () => { await act(async () => { pending['/api/v1/bolum-karsilastir'].res(pairData(16)); pending['/api/v1/bolumler'].res({ items: [] }) }) },
      count: (c) => { const a = c.querySelectorAll('a[href^="/bolum-karsilastir/"]'); return [a.length, a[0].parentElement!.children.length] },
    },
    {
      name: 'Kariyer', path: '/kariyer', pattern: '/kariyer', el: <Kariyer />,
      load: async () => { await resolveKariyer(8) },
      count: (c) => [c.querySelectorAll('div.md\\:grid-cols-2').length, c.querySelector('div.md\\:grid-cols-2')!.children.length],
    },
  ]
  const expected: Record<string, number[]> = {
    BolumDetay: [1, 12], 'Universiteler il': [1, 13], 'Universiteler hub': [1, 16], 'BolumVs hub': [16, 16], Kariyer: [1, 8],
  }
  const mountAt = (p: Page) => {
    for (const k of Object.keys(pending)) delete pending[k]
    return render(
      <MemoryRouter initialEntries={[p.path]}>
        <Routes><Route path={p.pattern} element={p.el} /></Routes>
      </MemoryRouter>,
    )
  }

  for (const p of pages) {
    it(`${p.name}: rıza yokken bölme yok, yuva yok`, async () => {
      enableAds() // yuva yapılandırılmış, rıza yok
      const { container } = mountAt(p)
      await p.load(); await flush()
      expect(inses(container).length).toBe(0)
      expect(container.querySelector('aside[aria-label="Reklam"]')).toBeNull()
      expect(p.count(container)).toEqual(expected[p.name])
    })

    it(`${p.name}: ray görünür geniş ekranda bölme yok, yuva yok`, async () => {
      enableAds()
      stubMatchMedia(true)
      setConsentRaw('granted')
      const { container } = mountAt(p)
      await p.load(); await flush()
      expect(inses(container).length).toBe(0)
      expect(p.count(container)).toEqual(expected[p.name])
    })

    it(`${p.name}: bayrak kapalıyken DOM aynı, yuva yok`, async () => {
      vi.stubEnv('VITE_ADSENSE_CLIENT', 'ca-pub-123')
      vi.stubEnv('VITE_ADSENSE_SLOT_RAIL', '456')
      vi.stubEnv('VITE_ADSENSE_SLOT_INLINE', '789')
      setConsentRaw('granted')
      const { container } = mountAt(p)
      await p.load(); await flush()
      expect(inses(container).length).toBe(0)
      expect(p.count(container)).toEqual(expected[p.name])
    })
  }
})
