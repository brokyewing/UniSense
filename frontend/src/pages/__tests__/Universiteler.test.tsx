import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom'

const apiFetch = vi.fn()
const seoTitle = vi.hoisted(() => vi.fn())

vi.mock('../../lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))
vi.mock('../../components/AdInline', () => ({ default: () => null }))
// Seo'yu başlığı kaydeden sahte bileşenle değiştir. Kayıt useEffect'te: yalnız COMMIT edilen kareler sayılır
// (React'in render sırasında state düzeltmesiyle attığı ilk geçiş ekrana çıkmaz).
vi.mock('../../components/Seo', async () => {
  const { useEffect } = await import('react')
  return {
    default: (p: { title: string }) => {
      useEffect(() => { seoTitle(p.title) }, [p.title])
      return null
    },
  }
})

import Universiteler from '../Universiteler'

const EMBED = {
  slug: 'istanbul', city: 'İSTANBUL', data_yili: 2026,
  uni_count: 2, devlet_count: 1, vakif_count: 1, total_programs: 6391,
  universities: [
    {
      code: 'u1', name: 'İstanbul Üniversitesi', type: 'DEVLET', district: 'Fatih', founded_year: 1453,
      department_count: 100, accreditation: 'YÖKAK', website: 'https://istanbul.edu.tr',
    },
    {
      code: 'u2', name: 'Vakıf Üniversitesi', type: 'VAKIF', district: 'Beşiktaş', founded_year: 1996,
      department_count: 50, accreditation: '', website: '',
    },
  ],
  top_programs: [
    {
      department_code: 'd1', department_name: 'Tıp', dept_slug: 'tip',
      university_name: 'İstanbul Üniversitesi', university_type: 'DEVLET', score_type: 'SAY',
      base_score: 510.5, base_rank: 100, quota: 10, scholarship: '',
    },
  ],
}

function gom(data: unknown = EMBED) {
  const el = document.createElement('script')
  el.type = 'application/json'
  el.id = 'prerender-uni'
  el.textContent = JSON.stringify(data)
  document.body.appendChild(el)
}

function renderAt(path = '/universiteler/istanbul') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/universiteler/:ilSlug" element={<Universiteler />} />
      </Routes>
    </MemoryRouter>,
  )
}

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')
const httpErr = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status })

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockRejectedValue(new Error('Failed to fetch'))
  document.getElementById('prerender-uni')?.remove()
  document.head.querySelector('meta[name="robots"]')?.remove()
  document.title = ''
})

const ANKARA = {
  ...EMBED,
  slug: 'ankara', city: 'ANKARA', uni_count: 1, devlet_count: 1, vakif_count: 0, total_programs: 1234,
  universities: [
    {
      code: 'a1', name: 'Ankara Üniversitesi', type: 'DEVLET', district: 'Çankaya', founded_year: 1946,
      department_count: 80, accreditation: '', website: 'https://ankara.edu.tr',
    },
  ],
  top_programs: [
    {
      ...EMBED.top_programs[0],
      department_code: 'da1', department_name: 'Hukuk', dept_slug: 'hukuk', university_name: 'Ankara Üniversitesi',
    },
  ],
}

function GitButonu() {
  const nav = useNavigate()
  return <button type="button" onClick={() => nav('/universiteler/ankara')}>ankara-git</button>
}

describe('Universiteler: gömülü veri API hatasında korunur', () => {
  it('ağ hatası → içerik kalır, hata/notFound/boş sayfa görünmez, noindex yok', async () => {
    gom()
    renderAt()

    expect(apiFetch).toHaveBeenCalledWith('/api/v1/universiteler/istanbul')
    expect(screen.getByText('6391')).toBeTruthy()
    expect(screen.getAllByText('İstanbul Üniversitesi').length).toBeGreaterThan(0)
    // ağ cevabı işlendikten sonra da içerik yerinde
    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(screen.getByText('6391')).toBeTruthy()
    expect(screen.queryByText(/Veri alınamadı/)).toBeNull()
    expect(screen.queryByText(/Bu şehir için üniversite kaydı bulunamadı/)).toBeNull()
    expect(screen.queryByText(/Şehir Rehberine Dön/)).toBeNull()
    expect(robots()).not.toBe('noindex, nofollow')
  })

  it.each([
    ['500', httpErr(500)],
    ['404', httpErr(404)],
  ])('API %s → gömülü içerik silinmez, noindex yok', async (_ad, err) => {
    apiFetch.mockRejectedValue(err)
    gom()
    renderAt()

    await waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(1))
    await Promise.resolve()
    expect(screen.getByText('6391')).toBeTruthy()
    expect(screen.getAllByText('İstanbul Üniversitesi').length).toBeGreaterThan(0)
    expect(screen.queryByText(/Veri alınamadı/)).toBeNull()
    expect(screen.queryByText(/Şehir Rehberine Dön/)).toBeNull()
    expect(robots()).not.toBe('noindex, nofollow')
  })

  it('API farklı veri dönerse içerik güncellenir', async () => {
    apiFetch.mockResolvedValue({
      ...EMBED,
      total_programs: 7000,
      top_programs: [{ ...EMBED.top_programs[0], department_code: 'd2', department_name: 'Hukuk', dept_slug: 'hukuk' }],
    })
    gom()
    renderAt()

    await waitFor(() => expect(screen.getByText('7000')).toBeTruthy())
    expect(screen.getByText('Hukuk')).toBeTruthy()
    expect(screen.queryByText('Tıp')).toBeNull()
    expect(screen.queryByText('6391')).toBeNull()
  })

  it('il değişimi (istanbul → ankara): API dönene dek eski il bir kare bile çizilmez, yükleme görünür', async () => {
    let ankaraCoz: (v: unknown) => void = () => {}
    apiFetch.mockImplementation((url: string) => {
      if (url === '/api/v1/universiteler/istanbul') return Promise.reject(new Error('Failed to fetch'))
      return new Promise((resolve) => { ankaraCoz = resolve })
    })
    gom() // istanbul gömülü verisi (ankara için değil)
    render(
      <MemoryRouter initialEntries={['/universiteler/istanbul']}>
        <GitButonu />
        <Routes>
          <Route path="/universiteler/:ilSlug" element={<Universiteler />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('6391')).toBeTruthy()
    expect(screen.getAllByText('İstanbul Üniversitesi').length).toBeGreaterThan(0)
    expect(seoTitle).toHaveBeenLastCalledWith(expect.stringContaining('İstanbul'))
    seoTitle.mockClear()

    fireEvent.click(screen.getByText('ankara-git'))
    // Aynı tık içinde (effect çalışmadan önceki kare dahil) eski ilin içeriği/başlığı HİÇ çizilmedi; spinner var.
    expect(screen.queryByText('6391')).toBeNull()
    expect(screen.queryByText('İstanbul Üniversitesi')).toBeNull()
    expect(screen.queryByText(/İstanbul Üniversiteleri ve YKS/)).toBeNull()
    expect(document.querySelector('.animate-spin')).toBeTruthy()
    expect(seoTitle.mock.calls.length).toBeGreaterThan(0)
    expect(seoTitle.mock.calls.map((c) => String(c[0]))).not.toContainEqual(expect.stringContaining('İstanbul'))
    expect(String(seoTitle.mock.calls[0][0])).toContain('Ankara')

    ankaraCoz(ANKARA)
    await waitFor(() => expect(screen.getByText('1234')).toBeTruthy())
    expect(screen.getAllByText('Ankara Üniversitesi').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { level: 1 }).textContent)
      .toBe('Ankara Üniversiteleri ve YKS Taban Puanları')
  })

  it('React h1 statik prerender h1 ile aynı: "… Üniversiteleri ve YKS Taban Puanları"', () => {
    gom()
    renderAt()

    expect(screen.getByRole('heading', { level: 1 }).textContent)
      .toBe('İstanbul Üniversiteleri ve YKS Taban Puanları')
  })
})
