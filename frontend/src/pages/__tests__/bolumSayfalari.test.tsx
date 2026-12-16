import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const apiFetch = vi.fn()

vi.mock('../../lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))

import BolumDetay from '../BolumDetay'
import BolumKatalog from '../BolumKatalog'

const prog = (code: string, uni: string, type: string, city = 'İstanbul') => ({
  department_code: code, university_name: uni, university_type: type, city,
  base_score: 400, base_rank: 1000, quota: 10,
})

// Canlı API biçimi: university_type BÜYÜK HARF (VAKIF/DEVLET/KKTC/YURTDIŞI).
const PROGRAMS = [
  prog('1', 'Vakıf Uni A', 'VAKIF'),
  prog('2', 'Vakıf Uni B', 'VAKIF', 'Ankara'),
  prog('3', 'Vakıf Uni C', 'VAKIF'),
  prog('4', 'Devlet Uni A', 'DEVLET'),
  prog('5', 'Devlet Uni B', 'DEVLET', 'İzmir'),
  prog('6', 'KKTC Uni A', 'KKTC', 'Lefkoşa'),
  prog('7', 'Yurtdışı Uni', 'YURTDIŞI', 'Berlin'),
]

const CONTENT = [
  'Türkiye\'deki üniversite adayları için tanıtım:',
  '',
  '**🎓 Bölüm Nedir:**',
  'Açıklama metni.',
  '',
  '**📚 Tipik Dersler:**',
  '*   Veri Yapıları',
  '*   Algoritmalar',
].join('\n')

function renderDetay() {
  apiFetch.mockResolvedValue({
    name: 'Bilgisayar Mühendisliği', program_count: PROGRAMS.length, content: CONTENT, programs: PROGRAMS,
  })
  return render(
    <MemoryRouter initialEntries={['/bolum/bilgisayar-muhendisligi']}>
      <Routes><Route path="/bolum/:slug" element={<BolumDetay />} /></Routes>
    </MemoryRouter>,
  )
}

const rowCount = () => document.querySelectorAll('tbody tr').length

beforeEach(() => { apiFetch.mockReset() })

describe('BolumDetay: tür süzgeci Türkçe duyarlı', () => {
  it('Vakıf süzgeci 3 VAKIF programını gösterir (0 değil)', async () => {
    renderDetay()
    await screen.findByRole('heading', { level: 1 })
    expect(rowCount()).toBe(7)
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Vakıf' } })
    expect(rowCount()).toBe(3)
    expect(screen.getByText('Vakıf Uni A')).toBeTruthy()
    expect(screen.queryByText('Devlet Uni A')).toBeNull()
  })

  it('Devlet süzgeci yalnız 2 DEVLET programını gösterir (KKTC/Yurtdışı hariç)', async () => {
    renderDetay()
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Devlet' } })
    expect(rowCount()).toBe(2)
    expect(screen.queryByText('KKTC Uni A')).toBeNull()
  })

  it('Şehir araması Türkçe büyük/küçük harfe duyarlı (İstanbul ← "istanbul")', async () => {
    renderDetay()
    await screen.findByRole('heading', { level: 1 })
    fireEvent.change(screen.getByPlaceholderText('Şehir'), { target: { value: 'istanbul' } })
    expect(rowCount()).toBe(3) // 1, 3, 4 numaralı programlar İstanbul'da
  })
})

describe('BolumDetay: rehber başlıkları', () => {
  it('**…:** satırı <h2> olur, madde (<li>) olmaz; gerçek maddeler <li> kalır', async () => {
    renderDetay()
    await screen.findByRole('heading', { level: 1 })
    const h2s = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
    expect(h2s).toContain('🎓 Bölüm Nedir:')
    expect(h2s).toContain('📚 Tipik Dersler:')
    const items = screen.getAllByRole('listitem').map((li) => li.textContent)
    expect(items).toEqual(['Veri Yapıları', 'Algoritmalar'])
    // fazladan '*' basılmıyor
    expect(document.body.textContent).not.toContain('*')
  })
})

describe('BolumKatalog: kategori etiketi', () => {
  const item = (slug: string, category: string) => ({
    slug, name: `Bölüm ${slug}`, category, program_count: 5, summary: 's',
  })

  it('4 gerçek kategori etiketli, bilinmeyen kategori okunur yedek etiketle', async () => {
    apiFetch.mockResolvedValue({
      items: [
        item('a', 'doga'), item('b', 'iktisat'), item('c', 'sosyal_hukuk'),
        item('d', 'diger'), item('e', 'muhendislik'), item('f', 'yeni_kategori'),
      ],
    })
    render(<MemoryRouter><BolumKatalog /></MemoryRouter>)
    const card = async (slug: string) => (await screen.findByText(`Bölüm ${slug}`)).closest('a') as HTMLElement
    expect(within(await card('a')).getByText('Doğa Bilimleri')).toBeTruthy()
    expect(within(await card('b')).getByText('İktisadi/İdari')).toBeTruthy()
    expect(within(await card('c')).getByText('Sosyal/Hukuk')).toBeTruthy()
    expect(within(await card('d')).getByText('Diğer')).toBeTruthy()
    expect(within(await card('e')).getByText('Mühendislik')).toBeTruthy()
    expect(within(await card('f')).getByText('Yeni kategori')).toBeTruthy()
  })
})
