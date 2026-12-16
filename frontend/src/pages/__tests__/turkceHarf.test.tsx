// IE-031: Türkçe harf dönüşümü hataları (H1, H2, H5) — sayfa düzeyinde.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
  clear: () => { store.clear() },
})

const apiFetch = vi.fn()
const recommend = vi.fn()
const yukleStub = vi.hoisted(() => () => {})
let authUser: any = null

vi.mock('../../lib/api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ user: authUser, isAuthed: !!authUser, loading: false }),
}))
vi.mock('@/services/hooks', () => ({
  useUserProfile: () => ({ profile: null, loading: false }),
  useIstatistik: () => ({ stats: null, loading: false, yukle: yukleStub }),
  useToast: () => ({ show: vi.fn() }),
  useTercihList: () => ({ tercihIds: new Set<string>(), busyCode: null, setBusyCode: vi.fn() }),
  useDgsTercih: () => ({ tercihIds: new Set<string>(), busyCode: null, setBusyCode: vi.fn() }),
  useKpssTercih: () => ({ tercihIds: new Set<string>(), busyCode: null, setBusyCode: vi.fn() }),
}))
const updateUserProfile = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/services/firestore-core', () => ({ updateUserProfile }))
vi.mock('@/services/firestore-plan', () => ({ getIstatistik: vi.fn(async () => null) }))
vi.mock('@/services/auth', () => ({
  getAuthProvider: () => 'password',
  deleteAccountAndData: vi.fn(),
}))
vi.mock('@/services/api', () => ({
  api: {
    recommend: (...a: unknown[]) => recommend(...a),
    dgsGecis: vi.fn(async () => ({ programlar: [] })),
  },
}))

import Ozetler from '../Ozetler'
import Recommend from '../Recommend'
import Profile from '../Profile'

beforeEach(() => {
  apiFetch.mockReset()
  recommend.mockReset()
  authUser = null
  localStorage.clear()
})

describe('H1 Ozetler: arama Türkçe harfe duyarlı', () => {
  const kartlar = [
    { slug: 'ikinci-dereceden-denklemler', ders: 'Matematik', seviye: 'TYT', konu: 'Denklemler',
      baslik: 'İkinci Dereceden Denklemler', ozet: 'Kök formülü.', maddeler: [] },
    { slug: 'logaritma', ders: 'Matematik', seviye: 'AYT', konu: 'Log', baslik: 'Logaritma', ozet: 'Log kuralları.', maddeler: [] },
  ]

  it('"ikinci" yazınca "İkinci Dereceden Denklemler" bulunur; "İKİNCİ" de bulur', async () => {
    apiFetch.mockResolvedValue({ kartlar })
    render(<MemoryRouter><Ozetler /></MemoryRouter>)
    await screen.findByText('Logaritma')
    const input = screen.getByRole('textbox')
    fireEvent.change(input, { target: { value: 'ikinci' } })
    expect(screen.getByText('İkinci Dereceden Denklemler')).toBeTruthy()
    expect(screen.queryByText('Logaritma')).toBeNull()
    fireEvent.change(input, { target: { value: 'İKİNCİ' } })
    expect(screen.getByText('İkinci Dereceden Denklemler')).toBeTruthy()
  })
})

describe('H2 Recommend: ?tur=dil URL parametresi', () => {
  const renderTur = (tur: string) => {
    recommend.mockResolvedValue({ safe: [], target: [], reach: [] })
    return render(
      <MemoryRouter initialEntries={[`/oneriler?tur=${encodeURIComponent(tur)}&sira=100000`]}>
        <Routes><Route path="/oneriler" element={<Recommend />} /></Routes>
      </MemoryRouter>,
    )
  }

  it.each([['dil', 'DİL'], ['DIL', 'DİL'], ['Dil', 'DİL'], ['soz', 'SÖZ'], ['söz', 'SÖZ'], ['ea', 'EA'], ['say', 'SAY']])(
    'tur=%s → score_type %s',
    async (girdi, beklenen) => {
      renderTur(girdi)
      await waitFor(() => expect(recommend).toHaveBeenCalled())
      expect(recommend.mock.calls[0][0].score_type).toBe(beklenen)
    },
  )

  it('geçersiz tür SAY\'a düşer', async () => {
    renderTur('abc')
    await waitFor(() => expect(recommend).toHaveBeenCalled())
    expect(recommend.mock.calls[0][0].score_type).toBe('SAY')
  })
})

describe('H5 Profile: avatar baş harfi', () => {
  it('"ilker" adının avatar harfi İ (I değil)', async () => {
    authUser = { uid: 'u1', displayName: 'ilker', email: 'ilker@example.com', photoURL: null }
    const { container } = render(<MemoryRouter><Profile /></MemoryRouter>)
    await screen.findByRole('heading', { level: 1 })
    const html = container.textContent || ''
    expect(html).toContain('İ')
    // avatar harfi tek başına bir öğe olarak İ olmalı
    const harfler = Array.from(container.querySelectorAll('*'))
      .filter((el) => el.children.length === 0 && (el.textContent || '').trim().length === 1)
      .map((el) => el.textContent!.trim())
    expect(harfler).toContain('İ')
    expect(harfler).not.toContain('I')
  })
})

describe('H4 Profile: tercih şehirleri kaydedilirken Türkçe büyütülür (Profile.tsx:682)', () => {
  it('"izmir, istanbul, kırklareli, iskenderun" → İZMİR, İSTANBUL, KIRKLARELİ, İSKENDERUN', async () => {
    authUser = { uid: 'u1', displayName: 'Ayşe', email: 'a@example.com', photoURL: null }
    render(<MemoryRouter><Profile /></MemoryRouter>)
    fireEvent.click(await screen.findByText('Sınav Profilim'))
    const input = await screen.findByPlaceholderText('İSTANBUL, ANKARA, İZMİR')
    fireEvent.change(input, { target: { value: 'izmir, istanbul, kırklareli, iskenderun' } })
    fireEvent.click(screen.getByText('Profili Kaydet'))
    await waitFor(() => expect(updateUserProfile).toHaveBeenCalled())
    expect((updateUserProfile.mock.calls[0] as any[])[1].preferredCities)
      .toEqual(['İZMİR', 'İSTANBUL', 'KIRKLARELİ', 'İSKENDERUN'])
  })
})
