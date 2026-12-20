// IE-042: auth modülü yüklenemezse AuthProvider sonsuz "yükleniyor"da kalmaz;
// başarısız yükleme önbelleğe takılmaz, sonraki çağrı modülü tekrar dener.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  watchAuth: vi.fn(),
  loginWithGoogle: vi.fn(),
  loginWithEmail: vi.fn(),
  registerWithEmail: vi.fn(),
  logout: vi.fn(),
}))

// `@/services/auth` bu dosyada baştan yüklenebilir değil; test içinde `authHazir` açılınca
// aynı fabrika çalışan modülü döner. AuthContext statik import EDİLMEZ (hoisted olurdu),
// dinamik `import` ile bu `vi.doMock`tan sonra yüklenir.
let authHazir = false
vi.doMock('@/services/auth', () => {
  if (!authHazir) throw new Error('auth modülü yüklenemedi')
  return mocks
})

const { AuthProvider, useAuth } = await import('../AuthContext')

let ctx: ReturnType<typeof useAuth> | null = null

function Probe() {
  ctx = useAuth()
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
  authHazir = false
  ctx = null
  mocks.watchAuth.mockReset().mockReturnValue(() => {})
  mocks.loginWithGoogle.mockReset()
  mocks.loginWithEmail.mockReset()
  mocks.registerWithEmail.mockReset()
  mocks.logout.mockReset()
})

describe('AuthContext: auth modülü yüklenemediğinde (IE-042)', () => {
  it('(a) yükleme reddedilince loading false olur, user null kalır, hata fırlamaz ve watchAuth çağrılmaz', async () => {
    kur()
    expect(screen.getByTestId('durum').textContent).toBe('yukleniyor')

    await waitFor(() => expect(ctx!.loading).toBe(false))
    expect(screen.getByTestId('durum').textContent).toBe('anonim')
    expect(ctx!.user).toBeNull()
    expect(ctx!.isAuthed).toBe(false)
    expect(mocks.watchAuth).not.toHaveBeenCalled()
  })

  it('(b) başarısız yüklemeden sonra yeni AuthProvider modülü tekrar dener; başarılıysa watchAuth + loginWithGoogle çalışır', async () => {
    const ilk = kur()
    await waitFor(() => expect(ctx!.loading).toBe(false))
    expect(mocks.watchAuth).not.toHaveBeenCalled()
    ilk.unmount()

    // Modül artık yüklenebilir: başarısız deneme önbellekte kalmamış olmalı.
    authHazir = true
    const kullanici = { uid: 'g1' }
    mocks.loginWithGoogle.mockResolvedValue(kullanici)

    kur()
    await waitFor(() => expect(mocks.watchAuth).toHaveBeenCalledTimes(1))
    expect(typeof mocks.watchAuth.mock.calls[0][0]).toBe('function')

    await expect(ctx!.loginWithGoogle('sayisal')).resolves.toBe(kullanici)
    expect(mocks.loginWithGoogle).toHaveBeenCalledWith('sayisal')
  })
})
