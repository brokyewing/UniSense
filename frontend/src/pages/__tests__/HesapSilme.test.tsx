import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({
  authState: { user: null as any, isAuthed: false, loading: false },
  hesabiSil: vi.fn(),
}))

vi.mock('../../components/three/LazyBackgroundScene', () => ({ default: () => null }))
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => h.authState }))
vi.mock('@/services/auth', () => ({
  getAuthProvider: (u: any) => u?.providerData?.[0]?.providerId === 'google.com' ? 'google' : 'email',
}))
vi.mock('@/services/hesapSilme', () => ({
  hesabiSil: h.hesabiSil,
  authHataMetni: (e: any) => e?.message ?? String(e),
}))

import HesapSilme from '../HesapSilme'

const emailUser = { uid: 'u1', email: 'a@b.c', providerData: [{ providerId: 'password' }] }
const googleUser = { uid: 'u2', email: 'g@b.c', providerData: [{ providerId: 'google.com' }] }

function renderPage() {
  return render(
    <MemoryRouter>
      <HesapSilme />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.hesabiSil.mockReset()
  h.authState.user = null
  h.authState.isAuthed = false
  h.authState.loading = false
  sessionStorage.clear()
})

describe('/hesap-silme — giriş yapmamış', () => {
  it('bilgi, "Giriş yap ve sil" bağlantısı ve e-posta ile talep seçeneğini gösterir', () => {
    renderPage()

    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/Hesabını ve\s*Verilerini Sil/)
    expect(screen.getByText(/Neler silinir/)).toBeTruthy()
    expect(screen.getByText(/sınırlı bir süre saklanır/)).toBeTruthy()
    expect(screen.queryByText(/30 gün/)).toBeNull()

    const giris = screen.getByRole('link', { name: /Giriş yap ve sil/ })
    expect(giris.getAttribute('href')).toBe('/giris')

    const mails = screen.getAllByRole('link').filter((a) => a.getAttribute('href')?.startsWith('mailto:iletisim@unisense.com.tr'))
    expect(mails.length).toBeGreaterThanOrEqual(1)

    expect(screen.queryByRole('button', { name: /Hesabımı Sil/ })).toBeNull()
  })

  it('"Giriş yap ve sil" tıklanınca girişten sonra dönüş işareti bırakır', () => {
    renderPage()
    fireEvent.click(screen.getByRole('link', { name: /Giriş yap ve sil/ }))
    expect(sessionStorage.getItem('unisense_giris_donusu')).toContain('/hesap-silme')
  })

  it('gizlilik ve koşullar bağlantıları var', () => {
    renderPage()
    expect(screen.getAllByRole('link', { name: /Gizlilik Politikası/ }).some((a) => a.getAttribute('href') === '/gizlilik')).toBe(true)
    expect(screen.getByRole('link', { name: /Kullanım Koşulları/ }).getAttribute('href')).toBe('/kullanim-kosullari')
  })
})

describe('/hesap-silme — giriş yapmış', () => {
  beforeEach(() => {
    h.authState.user = emailUser
    h.authState.isAuthed = true
  })

  it('onaylı silme düğmesini gösterir, "Giriş yap" göstermez', () => {
    renderPage()
    expect(screen.getByRole('button', { name: /Hesabımı Sil/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /Giriş yap ve sil/ })).toBeNull()
  })

  it('şifre girilmeden silme çağrılmaz; şifreyle çağrılır ve başarı gösterilir', async () => {
    h.hesabiSil.mockResolvedValue({ yol: 'backend' })
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Hesabımı Sil/ }))
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))
    expect(screen.getByRole('alert').textContent).toMatch(/şifreni girmelisin/)
    expect(h.hesabiSil).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('Mevcut şifren'), { target: { value: 'gizli' } })
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))

    await waitFor(() => expect(h.hesabiSil).toHaveBeenCalledWith(emailUser, 'gizli'))
    await waitFor(() => expect(screen.getByRole('status').textContent).toMatch(/silindi/))
  })

  it('silme hatasında mesaj gösterilir, başarı gösterilmez', async () => {
    h.hesabiSil.mockRejectedValue(new Error('Silme tamamlanamadı.'))
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Hesabımı Sil/ }))
    fireEvent.change(screen.getByPlaceholderText('Mevcut şifren'), { target: { value: 'gizli' } })
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/tamamlanamadı/))
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('401 oturum hatası: kart kaybolunca neden gösterilir ve /giris bağlantısı çıkar', async () => {
    h.hesabiSil.mockImplementation(async () => {
      h.authState.isAuthed = false
      h.authState.user = null
      throw Object.assign(new Error('Oturumun geçersiz olduğu için çıkış yapıldı.'), { kod: 'oturum' })
    })
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Hesabımı Sil/ }))
    fireEvent.change(screen.getByPlaceholderText('Mevcut şifren'), { target: { value: 'gizli' } })
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))

    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/çıkış yapıldı/))
    expect(screen.getByRole('link', { name: /^Giriş yap$/ }).getAttribute('href')).toBe('/giris')
    expect(screen.getByText(/Hesabın silinmedi/)).toBeTruthy()
  })

  it('Google kullanıcısı SİL yazmadan silemez', async () => {
    h.authState.user = googleUser
    h.hesabiSil.mockResolvedValue({ yol: 'backend' })
    renderPage()

    fireEvent.click(screen.getByRole('button', { name: /Hesabımı Sil/ }))
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))
    expect(screen.getByRole('alert').textContent).toMatch(/SİL yazmalısın/)
    expect(h.hesabiSil).not.toHaveBeenCalled()

    fireEvent.change(screen.getByPlaceholderText('SİL'), { target: { value: 'sil' } })
    fireEvent.click(screen.getByRole('button', { name: /Kalıcı Olarak Sil/ }))
    await waitFor(() => expect(h.hesabiSil).toHaveBeenCalledWith(googleUser, undefined))
  })
})
