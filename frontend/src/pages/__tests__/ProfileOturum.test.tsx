import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const h = vi.hoisted(() => ({
  authState: { user: null as any, isAuthed: false, loading: false },
  hesabiSil: vi.fn(),
  navCalls: [] as string[],
}))

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => h.authState }))
vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))
vi.mock('@/services/auth', () => ({ getAuthProvider: () => 'email' }))
vi.mock('@/services/hesapSilme', () => ({
  hesabiSil: (...args: any[]) => h.hesabiSil(...args),
  authHataMetni: (e: any) => e?.message ?? String(e),
}))
vi.mock('@/services/hooks', () => ({
  useUserProfile: () => ({ profile: null, setProfile: vi.fn(), loading: false }),
  useIstatistik: () => ({ stats: null, loading: false, yukle: vi.fn() }),
}))
vi.mock('@/services/firestore-plan', () => ({ getIstatistik: vi.fn() }))
vi.mock('../../lib/oyun', () => ({
  hesaplaXP: () => 0, seviyeBilgi: () => ({ seviye: 1, ilerleme: 0 }), kazanilanRozetler: () => [],
}))

import Profile from '../Profile'

function renderProfile() {
  return render(
    <MemoryRouter initialEntries={['/profil']}>
      <Routes>
        <Route path="/profil" element={<Profile />} />
        <Route path="/giris" element={<div>Giriş sayfası işareti</div>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.hesabiSil.mockReset()
  h.navCalls.length = 0
  h.authState.user = { uid: 'u1', email: 'a@b.c', displayName: 'A' }
  h.authState.isAuthed = true
  h.authState.loading = false
})

describe('Profile — 401 oturum sonrası', () => {
  it('boş sayfa yerine açıklama ve /giris bağlantısı gösterir, sessizce yönlendirmez', async () => {
    h.hesabiSil.mockImplementation(async () => {
      h.authState.isAuthed = false
      h.authState.user = null
      throw Object.assign(new Error('Oturumun geçersiz olduğu için çıkış yapıldı.'), { kod: 'oturum' })
    })
    renderProfile()

    // IE-046: HesapSilmeKarti lazy yüklenir; ilk boyamada Suspense fallback görünür.
    fireEvent.click(await screen.findByRole('button', { name: /Hesabımı Sil/ }))
    fireEvent.change(screen.getByPlaceholderText('Mevcut şifren'), { target: { value: 'gizli' } })
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/çıkış yapıldı/))
    expect(screen.getByRole('alert').textContent).toMatch(/Hesabın silinmedi/)
    expect(screen.getByRole('link', { name: /^Giriş yap$/ }).getAttribute('href')).toBe('/giris')
    expect(screen.queryByText('Giriş sayfası işareti')).toBeNull()
    expect(screen.queryByRole('button', { name: /Hesabımı Sil/ })).toBeNull()
  })
})
