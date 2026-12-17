// IE-034: prerender içeriği React yüklenirken silinmemeli; gömülü veriyle il sayfası spinner'sız açılmalı.
import { describe, it, expect, vi, beforeEach } from 'vitest'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
  clear: () => { store.clear() },
})

// Gerçek createRoot kullanılıyor (RTL değil): act ortamı kapalı.
;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false

async function waitFor(fn: () => void, ms = 4000) {
  const t0 = Date.now()
  for (;;) {
    try { fn(); return } catch (e) { if (Date.now() - t0 > ms) throw e }
    await new Promise((r) => setTimeout(r, 20))
  }
}

const apiFetch = vi.fn()
vi.mock('./api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../components/three/LazyBackgroundScene', () => ({ default: () => null }))
vi.mock('../components/PWAInstallPrompt', () => ({ default: () => null }))
vi.mock('@/services/auth', () => ({
  watchAuth: () => () => {},
  loginWithGoogle: vi.fn(), loginWithEmail: vi.fn(), registerWithEmail: vi.fn(), logout: vi.fn(),
  getAuthProvider: () => 'password',
}))
vi.mock('@/services/hooks', () => ({
  useUserProfile: () => ({ profile: null, loading: false }),
  useIstatistik: () => ({ stats: null, loading: false, yukle: () => {} }),
  useToast: () => ({ show: () => {} }),
  useTercihList: () => ({ tercihIds: new Set(), busyCode: null, setBusyCode: () => {} }),
}))

import { start } from './bootstrap'
import { jsonGom } from './prerenderData'

const IL = {
  slug: 'istanbul', city: 'İSTANBUL', data_yili: 2026, uni_count: 1, devlet_count: 1, vakif_count: 0, total_programs: 3,
  universities: [{ code: '1', name: 'Test Üniversitesi', type: 'DEVLET', district: 'Fatih', founded_year: 1900, department_count: 3, accreditation: '', website: null }],
  top_programs: [],
}

function kur(pathname: string, embed = '') {
  document.body.innerHTML = `<div id="root"><main><h1>PRERENDER BAŞLIK</h1><p>statik içerik</p></main></div>${embed}`
  window.history.replaceState({}, '', pathname)
  return document.getElementById('root') as HTMLElement
}

/** `#root` her değiştiğinde (commit sonrası) anlık durumu kaydeder. */
function izle(root: HTMLElement) {
  const kayit: Array<{ h1: boolean; spin: boolean; yedek: boolean }> = []
  const snap = () => ({
    h1: !!root.querySelector('h1'),
    spin: !!root.querySelector('.animate-spin'),
    yedek: /Yükleniyor/.test(root.textContent || ''),
  })
  kayit.push(snap())
  const mo = new MutationObserver(() => kayit.push(snap()))
  mo.observe(root, { childList: true, subtree: true, characterData: true })
  return { kayit, dur: () => mo.disconnect() }
}

beforeEach(() => {
  apiFetch.mockReset()
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = false // RTL beforeAll'u true yapar
})

describe('bootstrap: önyükleme + gömülü veri', () => {
  it('/universiteler/:il — ağ HİÇ yanıt vermese de içerik ilk React çiziminde gelir; h1 hiç kaybolmaz, spinner/yedek yok', async () => {
    apiFetch.mockReturnValue(new Promise(() => {})) // asılı kalan ağ (yerelde CORS vb.)
    const root = kur('/universiteler/istanbul', jsonGom('prerender-uni', IL))
    const { kayit, dur } = izle(root)
    await start(root)
    await waitFor(() => expect(root.textContent).toContain('Test Üniversitesi'))
    await new Promise((r) => setTimeout(r, 150))
    dur()
    expect(kayit.length).toBeGreaterThan(1)
    expect(kayit.every((k) => k.h1)).toBe(true)
    expect(kayit.some((k) => k.spin || k.yedek)).toBe(false)
    expect(root.textContent).not.toContain('PRERENDER BAŞLIK')
  })

  it('gömülü veri ağdan gelen aynı veriyle tazelenince içerik yeniden çizilmez (aynı DOM düğümü)', async () => {
    apiFetch.mockResolvedValue(JSON.parse(JSON.stringify(IL)))
    const root = kur('/universiteler/istanbul', jsonGom('prerender-uni', IL))
    await start(root)
    await waitFor(() => expect(root.textContent).toContain('Test Üniversitesi'))
    const kart = Array.from(root.querySelectorAll('h3')).find((h) => h.textContent === 'Test Üniversitesi')!
    await new Promise((r) => setTimeout(r, 100))
    expect(apiFetch).toHaveBeenCalled()
    expect(Array.from(root.querySelectorAll('h3')).find((h) => h.textContent === 'Test Üniversitesi')).toBe(kart)
  })

  it('başka rota (/bolum): önyükleme sayesinde prerender h1 ilk React çiziminde bile yedek/spinner ile değişmez', async () => {
    apiFetch.mockReturnValue(new Promise(() => {}))
    const root = kur('/takvim')
    const { kayit, dur } = izle(root)
    await start(root)
    await new Promise((r) => setTimeout(r, 300))
    dur()
    expect(kayit.some((k) => k.yedek)).toBe(false)
  })

  it('gömülü veri başka ile aitse (slug uyuşmaz) kullanılmaz: ağ beklenir', async () => {
    apiFetch.mockReturnValue(new Promise(() => {}))
    const root = kur('/universiteler/ankara', jsonGom('prerender-uni', IL))
    await start(root)
    await waitFor(() => expect(root.querySelector('.animate-spin')).not.toBeNull())
    expect(root.textContent).not.toContain('Test Üniversitesi')
  })
})
