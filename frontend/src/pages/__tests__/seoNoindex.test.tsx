import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const apiFetch = vi.fn()

vi.mock('../../lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }))
vi.mock('@/services/hooks', () => ({ useUserProfile: () => ({ profile: null }) }))
vi.mock('@/services/firestore-prefs', () => ({
  watchLgsTercih: () => () => {},
  addToLgsTercih: vi.fn(),
  removeFromLgsTercih: vi.fn(),
  lgsTercihKey: () => 'k',
}))

import BolumDetay from '../BolumDetay'
import OzetDetay from '../OzetDetay'
import BolumVs from '../BolumVs'
import Universiteler from '../Universiteler'
import LGS from '../LGS'

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')

function renderAt(path: string, pattern: string, el: JSX.Element) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path={pattern} element={el} /></Routes>
    </MemoryRouter>,
  )
}

const err = (status: number, code?: string) =>
  Object.assign(new Error(`HTTP ${status}`), { status, ...(code ? { code } : {}) })

beforeEach(() => {
  apiFetch.mockReset()
  document.head.querySelector('meta[name="robots"]')?.remove()
  document.title = ''
})

describe('soft-404: yalnız gerçek 404\'te noindex', () => {
  it('OzetDetay: bilinmeyen slug → noindex, nofollow', async () => {
    apiFetch.mockResolvedValue({ kartlar: [{ slug: 'baska', baslik: 'X', ders: 'Mat', ozet: 'o', konu: 'k' }] })
    renderAt('/ozet/yok', '/ozet/:slug', <OzetDetay />)
    await screen.findByText('Bu özet bulunamadı.')
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))
  })

  it('OzetDetay: ağ hatasında noindex YOK', async () => {
    apiFetch.mockRejectedValue(new Error('Failed to fetch'))
    renderAt('/ozet/x', '/ozet/:slug', <OzetDetay />)
    await screen.findByText('Bu özet şu an yüklenemedi. Biraz sonra tekrar dene.')
    expect(robots()).not.toBe('noindex, nofollow')
  })

  it('BolumDetay: API 404 (not_found) → noindex, nofollow', async () => {
    apiFetch.mockRejectedValue(err(404, 'not_found'))
    renderAt('/bolum/yok', '/bolum/:slug', <BolumDetay />)
    await screen.findByText('Bu bölüm için henüz rehber yok.')
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))
  })

  it('BolumDetay: 500 hatasında index, follow', async () => {
    apiFetch.mockRejectedValue(err(500))
    renderAt('/bolum/x', '/bolum/:slug', <BolumDetay />)
    await screen.findByText('HTTP 500')
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('BolumVs: 404 (not_found) → noindex; 500 → index', async () => {
    apiFetch.mockRejectedValue(err(404, 'not_found'))
    const a = renderAt('/bolum-karsilastir/a-vs-b', '/bolum-karsilastir/:vsSlug', <BolumVs />)
    await screen.findByText('Karşılaştırılacak bölüm çifti bulunamadı.')
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))
    a.unmount()

    apiFetch.mockRejectedValue(err(500))
    renderAt('/bolum-karsilastir/a-vs-b', '/bolum-karsilastir/:vsSlug', <BolumVs />)
    await screen.findByText('HTTP 500')
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('Universiteler: 404 (not_found) → noindex; 500 → index', async () => {
    apiFetch.mockRejectedValue(err(404, 'not_found'))
    const a = renderAt('/universiteler/yok', '/universiteler/:ilSlug', <Universiteler />)
    await screen.findByText('Bu şehir için üniversite kaydı bulunamadı.')
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))
    a.unmount()

    apiFetch.mockRejectedValue(err(500))
    renderAt('/universiteler/yok', '/universiteler/:ilSlug', <Universiteler />)
    await screen.findByText('HTTP 500')
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('LGS: il 404 (not_found) → noindex; 500 → index', async () => {
    apiFetch.mockImplementation((u: string) => (u.includes('/lgs/il/') ? Promise.reject(err(404, 'not_found')) : Promise.resolve({ items: [] })))
    const a = renderAt('/lgs/yok', '/lgs/:ilSlug', <LGS />)
    await screen.findByText('Bu il için LGS lise verisi bulunamadı.')
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))
    a.unmount()

    apiFetch.mockImplementation((u: string) => (u.includes('/lgs/il/') ? Promise.reject(err(500)) : Promise.resolve({ items: [] })))
    renderAt('/lgs/yok', '/lgs/:ilSlug', <LGS />)
    await screen.findByText('HTTP 500')
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('BolumDetay: kodsuz 404 (HTML/proxy) → noindex YOK, hata mesajı', async () => {
    apiFetch.mockRejectedValue(err(404))
    renderAt('/bolum/yok', '/bolum/:slug', <BolumDetay />)
    await screen.findByText('HTTP 404')
    expect(screen.queryByText('Bu bölüm için henüz rehber yok.')).toBeNull()
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('BolumVs: kodsuz 404 (HTML/proxy) → noindex YOK, hata mesajı', async () => {
    apiFetch.mockRejectedValue(err(404))
    renderAt('/bolum-karsilastir/a-vs-b', '/bolum-karsilastir/:vsSlug', <BolumVs />)
    await screen.findByText('HTTP 404')
    expect(screen.queryByText('Karşılaştırılacak bölüm çifti bulunamadı.')).toBeNull()
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('Universiteler: kodsuz 404 (HTML/proxy) → noindex YOK, hata mesajı', async () => {
    apiFetch.mockRejectedValue(err(404))
    renderAt('/universiteler/yok', '/universiteler/:ilSlug', <Universiteler />)
    await screen.findByText('HTTP 404')
    expect(screen.queryByText('Bu şehir için üniversite kaydı bulunamadı.')).toBeNull()
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('LGS: kodsuz 404 (HTML/proxy) → noindex YOK, hata mesajı', async () => {
    apiFetch.mockImplementation((u: string) => (u.includes('/lgs/il/') ? Promise.reject(err(404)) : Promise.resolve({ items: [] })))
    renderAt('/lgs/yok', '/lgs/:ilSlug', <LGS />)
    await screen.findByText('HTTP 404')
    expect(screen.queryByText('Bu il için LGS lise verisi bulunamadı.')).toBeNull()
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })

  it('503 hizmet_hazir_degil → index, follow (kayıt yok sayılmaz)', async () => {
    apiFetch.mockRejectedValue(err(503, 'hizmet_hazir_degil'))
    renderAt('/bolum/tip', '/bolum/:slug', <BolumDetay />)
    await screen.findByText('HTTP 503')
    expect(screen.queryByText('Bu bölüm için henüz rehber yok.')).toBeNull()
    await waitFor(() => expect(robots()).toBe('index, follow'))
  })
})

describe('geçici başlık (veri gelmeden)', () => {
  const never = () => new Promise(() => {})

  it('/lgs/adiyaman → "Adıyaman" (slug\'daki "Adiyaman" değil)', async () => {
    apiFetch.mockImplementation(never)
    renderAt('/lgs/adiyaman', '/lgs/:ilSlug', <LGS />)
    await waitFor(() => expect(document.title).toContain('Adıyaman'))
    expect(document.title).not.toContain('Adiyaman')
  })

  it('/universiteler/adiyaman → "Adıyaman"', async () => {
    apiFetch.mockImplementation(never)
    renderAt('/universiteler/adiyaman', '/universiteler/:ilSlug', <Universiteler />)
    await waitFor(() => expect(document.title).toContain('Adıyaman'))
    expect(document.title).not.toContain('Adiyaman')
  })
})
