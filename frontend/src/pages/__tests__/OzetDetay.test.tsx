import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'

const apiFetch = vi.fn()

vi.mock('../../lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))

import OzetDetay from '../OzetDetay'

const robots = () => document.head.querySelector('meta[name="robots"]')?.getAttribute('content')

const tam = {
  slug: 'a', ders: 'Matematik', seviye: 'TYT', konu: 'Konu A', baslik: 'Kart Alfa', ozet: 'Alfa özeti.',
  maddeler: ['x + y = z'],
  aciklama: ['Birinci anlatım paragrafı.', 'İkinci anlatım paragrafı.'],
  ornekler: [{ soru: 'Soru bir mi?', cozum: ['Adım bir', 'Adım iki'], cevap: '42' }],
  sik_hatalar: ['Hata bir', 'Hata iki'],
  ilgili: ['b'],
}
const ikinci = { slug: 'b', ders: 'Fizik', seviye: 'TYT', konu: 'Konu B', baslik: 'Kart Beta', ozet: 'Beta özeti.', maddeler: ['F = m · a'] }

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <nav>
        <Link to="/ozet/a">git-a</Link>
        <Link to="/ozet/b">git-b</Link>
        <Link to="/ozet/yok">git-yok</Link>
      </nav>
      <Routes><Route path="/ozet/:slug" element={<OzetDetay />} /></Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  apiFetch.mockReset()
  document.head.querySelector('meta[name="robots"]')?.remove()
  document.title = ''
})

describe('OzetDetay: yeni bölümler', () => {
  it('tüm alanlar varken bölümleri sırayla gösterir', async () => {
    apiFetch.mockResolvedValue({ kartlar: [tam, ikinci] })
    renderAt('/ozet/a')
    await screen.findByRole('heading', { level: 1, name: /Kart Alfa/ })

    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(h2).toEqual(['Konu anlatımı', 'Çözümlü örnekler', 'Sık yapılan hatalar', 'İlgili özetler'])

    expect(screen.getByText('Birinci anlatım paragrafı.')).toBeTruthy()
    expect(screen.getByText('Soru bir mi?')).toBeTruthy()
    expect(screen.getByText('Adım iki')).toBeTruthy()
    expect(screen.getByText('Hata bir')).toBeTruthy()
    const cevap = screen.getByText('Cevap:').parentElement
    expect(cevap?.textContent).toBe('Cevap: 42')

    const link = screen.getByRole('link', { name: 'Kart Beta' })
    expect(link.getAttribute('href')).toBe('/ozet/b')
  })

  it('alanlar yokken bölüm çıkmaz (geriye uyumlu)', async () => {
    apiFetch.mockResolvedValue({ kartlar: [ikinci] })
    renderAt('/ozet/b')
    await screen.findByRole('heading', { level: 1, name: /Kart Beta/ })
    expect(screen.queryAllByRole('heading', { level: 2 })).toHaveLength(0)
    expect(screen.queryByText('Çözümlü örnekler')).toBeNull()
  })
})

describe('OzetDetay: SPA geçişlerinde bayat durum yok', () => {
  it('geçerli → eksik → geçerli: robots ve başlık güncel slug\'ı izler', async () => {
    apiFetch.mockResolvedValue({ kartlar: [tam, ikinci] })
    renderAt('/ozet/a')
    await screen.findByRole('heading', { level: 1, name: /Kart Alfa/ })
    await waitFor(() => expect(robots()).toBe('index, follow'))
    expect(document.title).toContain('Kart Alfa')

    fireEvent.click(screen.getByText('git-yok'))
    await screen.findByText('Bu özet bulunamadı.')
    expect(screen.queryByRole('heading', { level: 1, name: /Kart Alfa/ })).toBeNull()
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))
    expect(document.title).toBe('Özet Bulunamadı | UniSense')

    fireEvent.click(screen.getByText('git-b'))
    await screen.findByRole('heading', { level: 1, name: /Kart Beta/ })
    await waitFor(() => expect(robots()).toBe('index, follow'))
    expect(document.title).toContain('Kart Beta')
    expect(document.title).not.toContain('Bulunamadı')
  })

  it('eksik → başka slug + ağ hatası: noindex kalmaz', async () => {
    apiFetch.mockResolvedValueOnce({ kartlar: [tam, ikinci] })
    renderAt('/ozet/yok')
    await screen.findByText('Bu özet bulunamadı.')
    await waitFor(() => expect(robots()).toBe('noindex, nofollow'))

    apiFetch.mockRejectedValueOnce(new Error('Failed to fetch'))
    fireEvent.click(screen.getByText('git-a'))
    await screen.findByText('Bu özet şu an yüklenemedi. Biraz sonra tekrar dene.')
    await waitFor(() => expect(robots()).toBe('index, follow'))
    expect(screen.queryByText('Bu özet bulunamadı.')).toBeNull()
  })

  it('ağ hatası: başlık değişmez (prerender başlığı ezilmez), robots index, ayrı kullanıcı metni', async () => {
    document.title = 'Prerender Başlığı'
    apiFetch.mockRejectedValue(new Error('Failed to fetch'))
    renderAt('/ozet/a')
    await screen.findByText('Bu özet şu an yüklenemedi. Biraz sonra tekrar dene.')
    await waitFor(() => expect(robots()).toBe('index, follow'))
    expect(document.title).toBe('Prerender Başlığı')
    expect(screen.queryByText('Bu özet bulunamadı.')).toBeNull()
  })

  it('gerçek kayıt yok: "bulunamadı" metni ve "←" bağlantısı', async () => {
    apiFetch.mockResolvedValue({ kartlar: [tam] })
    renderAt('/ozet/yok')
    await screen.findByText('Bu özet bulunamadı.')
    expect(screen.queryByText('Bu özet şu an yüklenemedi. Biraz sonra tekrar dene.')).toBeNull()
    expect(screen.getByRole('link', { name: '← Formül özetlerine dön' }).getAttribute('href')).toBe('/ozetler')
  })

  it('geçerli → yükleniyor: eski kartın başlığı gösterilmez', async () => {
    apiFetch.mockResolvedValueOnce({ kartlar: [tam, ikinci] })
    renderAt('/ozet/a')
    await screen.findByRole('heading', { level: 1, name: /Kart Alfa/ })

    apiFetch.mockImplementationOnce(() => new Promise(() => {}))
    fireEvent.click(screen.getByText('git-b'))
    await waitFor(() => expect(screen.queryByRole('heading', { level: 1, name: /Kart Alfa/ })).toBeNull())
    expect(screen.queryByRole('heading', { level: 1, name: /Kart Beta/ })).toBeNull()
  })
})
