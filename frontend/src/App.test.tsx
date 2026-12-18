import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const a = vi.hoisted(() => ({ authed: false }))

vi.mock('./contexts/AuthContext', () => ({
  useAuth: () => ({ user: a.authed ? { uid: 'u1' } : null, isAuthed: a.authed, loading: false, logout: vi.fn() }),
}))
vi.mock('./lib/usage', () => ({ useAppTime: () => {} }))
vi.mock('./lib/analytics', () => ({
  initAnalytics: () => {}, identify: () => {}, capturePageview: () => {}, resetIdentity: () => {},
}))
vi.mock('./lib/api', () => ({ apiFetch: () => Promise.resolve({}) }))
vi.mock('./components/ThemeToggle', () => ({ default: () => null }))
vi.mock('./components/Logo', () => ({ default: () => null }))
vi.mock('./components/Seo', () => ({ default: () => null }))

import App from './App'
import { donusIsaretle } from './services/girisDonusu'

function renderApp() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<App />}>
          <Route path="/" element={<div>Ana sayfa işareti</div>} />
          <Route path="/hesap-silme" element={<div>Hesap silme sayfası işareti</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  sessionStorage.clear()
  a.authed = false
})
afterEach(() => vi.restoreAllMocks())

describe('App — girişten sonra dönüş yönlendirmesi', () => {
  it('işaretli giriş /hesap-silme sayfasına gider ve işareti tüketir', async () => {
    donusIsaretle('/hesap-silme')
    a.authed = true
    renderApp()

    await waitFor(() => expect(screen.getByText('Hesap silme sayfası işareti')).toBeTruthy())
    expect(sessionStorage.getItem('unisense_giris_donusu')).toBeNull()
  })

  it('işaretsiz normal giriş ana sayfada kalır', async () => {
    a.authed = true
    renderApp()

    expect(await screen.findByText('Ana sayfa işareti')).toBeTruthy()
    expect(screen.queryByText('Hesap silme sayfası işareti')).toBeNull()
  })

  it('kalan işaret tüketildikten sonra sonraki normal girişi yönlendirmez', async () => {
    donusIsaretle('/hesap-silme')
    a.authed = true
    const ilk = renderApp()
    await waitFor(() => expect(screen.getByText('Hesap silme sayfası işareti')).toBeTruthy())
    ilk.unmount()

    renderApp() // aynı sessionStorage: işaret tüketilmiş olmalı
    expect(await screen.findByText('Ana sayfa işareti')).toBeTruthy()
    expect(screen.queryByText('Hesap silme sayfası işareti')).toBeNull()
  })

  it('izin listesi dışı kalan işaret yönlendirmez', async () => {
    sessionStorage.setItem('unisense_giris_donusu', JSON.stringify({ to: '/\\evil.com', t: Date.now() }))
    a.authed = true
    renderApp()

    expect(await screen.findByText('Ana sayfa işareti')).toBeTruthy()
    expect(sessionStorage.getItem('unisense_giris_donusu')).toBeNull()
  })
})
