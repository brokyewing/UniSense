// IE-041: AuthProvider Firebase Auth'u tembel yükler; oturum/giriş/çıkış/loading davranışı aynı kalır.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, act, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  watchAuth: vi.fn(),
  loginWithGoogle: vi.fn(),
  loginWithEmail: vi.fn(),
  registerWithEmail: vi.fn(),
  logout: vi.fn(),
}))
vi.mock('@/services/auth', () => mocks)

import { AuthProvider, useAuth } from '../AuthContext'

let ctx: ReturnType<typeof useAuth> | null = null
const gorunumler: Array<{ user: any; loading: boolean }> = []

function Probe() {
  ctx = useAuth()
  gorunumler.push({ user: ctx.user, loading: ctx.loading })
  return <div data-testid="durum">{ctx.loading ? 'yukleniyor' : ctx.user ? `girisli:${ctx.user.uid}` : 'anonim'}</div>
}

function kur() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
}

beforeEach(() => {
  ctx = null
  gorunumler.length = 0
  mocks.watchAuth.mockReset().mockReturnValue(() => {})
  mocks.loginWithGoogle.mockReset()
  mocks.loginWithEmail.mockReset()
  mocks.registerWithEmail.mockReset()
  mocks.logout.mockReset()
})

describe('AuthContext: tembel auth yüklemesi', () => {
  it('(a) ilk render: çocuk hemen çizilir, user null + loading true; watchAuth çağrılır', async () => {
    kur()
    expect(screen.getByTestId('durum').textContent).toBe('yukleniyor')
    expect(gorunumler[0]).toEqual({ user: null, loading: true })

    await waitFor(() => expect(mocks.watchAuth).toHaveBeenCalledTimes(1))
    expect(typeof mocks.watchAuth.mock.calls[0][0]).toBe('function')
  })

  it('(b) watchAuth callback: kullanıcı → user + loading false + isAuthed true; null → isAuthed false', async () => {
    kur()
    await waitFor(() => expect(mocks.watchAuth).toHaveBeenCalledTimes(1))
    const cb = mocks.watchAuth.mock.calls[0][0]

    act(() => cb({ uid: 'u1' }))
    expect(ctx!.user).toEqual({ uid: 'u1' })
    expect(ctx!.loading).toBe(false)
    expect(ctx!.isAuthed).toBe(true)

    act(() => cb(null))
    expect(ctx!.user).toBeNull()
    expect(ctx!.isAuthed).toBe(false)
  })

  it('(c) loginWithGoogle/loginWithEmail/register/logout doğru argümanlarla çağrılır, değeri döner', async () => {
    const kullanici = { uid: 'g1' }
    mocks.loginWithGoogle.mockResolvedValue(kullanici)
    mocks.loginWithEmail.mockResolvedValue({ uid: 'e1' })
    mocks.registerWithEmail.mockResolvedValue({ uid: 'r1' })
    mocks.logout.mockResolvedValue(undefined)

    kur()
    await waitFor(() => expect(mocks.watchAuth).toHaveBeenCalledTimes(1))

    await expect(ctx!.loginWithGoogle('sayisal')).resolves.toBe(kullanici)
    expect(mocks.loginWithGoogle).toHaveBeenCalledWith('sayisal')

    await expect(ctx!.loginWithEmail('a@b.c', 'x')).resolves.toEqual({ uid: 'e1' })
    expect(mocks.loginWithEmail).toHaveBeenCalledWith('a@b.c', 'x')

    await expect(ctx!.register('a@b.c', 'x', 'Ad', 'esit')).resolves.toEqual({ uid: 'r1' })
    expect(mocks.registerWithEmail).toHaveBeenCalledWith('a@b.c', 'x', 'Ad', 'esit')

    await expect(ctx!.logout()).resolves.toBeUndefined()
    expect(mocks.logout).toHaveBeenCalledTimes(1)
  })

  it('(d) watchAuth fonksiyon döndürmezse loading false olur', async () => {
    mocks.watchAuth.mockReturnValue(undefined)
    kur()
    await waitFor(() => expect(ctx!.loading).toBe(false))
    expect(ctx!.user).toBeNull()
  })

  it('(e) unmount: unsub cleanup\'ta çağrılır; sonradan gelen callback durumu güncellemez', async () => {
    const unsub = vi.fn()
    mocks.watchAuth.mockImplementation(() => unsub)
    const { unmount } = kur()
    await waitFor(() => expect(mocks.watchAuth).toHaveBeenCalledTimes(1))
    const cb = mocks.watchAuth.mock.calls[0][0]
    const onceki = ctx!

    unmount()
    expect(unsub).toHaveBeenCalledTimes(1)

    act(() => cb({ uid: 'gec' }))
    expect(onceki.user).toBeNull()
    expect(ctx!.user).toBeNull()
  })

  it('(e2) auth modülü yüklenmeden unmount edilirse watchAuth hiç çağrılmaz', async () => {
    const { unmount } = kur()
    unmount()
    await new Promise((r) => setTimeout(r, 0))
    expect(mocks.watchAuth).not.toHaveBeenCalled()
  })
})
