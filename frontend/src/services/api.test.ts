// IE-041: apiFetch Authorization başlığını tembel yüklenen `./auth` üzerinden kurar.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockAuth = vi.hoisted(() => ({
  currentUser: null as null | { getIdToken: ReturnType<typeof vi.fn> },
}))
vi.mock('./auth', () => ({ auth: mockAuth }))

import { apiFetch } from './api'

const getIdToken = vi.fn<() => Promise<string>>()
let fetchMock: ReturnType<typeof vi.fn>

function basariliYanit() {
  return new Response(JSON.stringify({ ok: true }), { status: 200 })
}

function basliklar(): Record<string, string> {
  return fetchMock.mock.calls[0][1].headers
}

beforeEach(() => {
  getIdToken.mockReset()
  mockAuth.currentUser = null
  fetchMock = vi.fn().mockImplementation(() => Promise.resolve(basariliYanit()))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('api authHeaders (tembel ./auth)', () => {
  it('currentUser varsa Authorization: Bearer <getIdToken sonucu>', async () => {
    getIdToken.mockResolvedValue('tok-123')
    mockAuth.currentUser = { getIdToken }

    await apiFetch('/api/v1/health')

    expect(getIdToken).toHaveBeenCalledTimes(1)
    expect(basliklar()['Authorization']).toBe('Bearer tok-123')
  })

  it('currentUser null ise Authorization yok', async () => {
    await apiFetch('/api/v1/health')
    expect(basliklar()['Authorization']).toBeUndefined()
  })

  it('token parametresi verilirse o kullanılır, getIdToken çağrılmaz', async () => {
    mockAuth.currentUser = { getIdToken }

    await apiFetch('/api/v1/health', { token: 'elle-token' })

    expect(basliklar()['Authorization']).toBe('Bearer elle-token')
    expect(getIdToken).not.toHaveBeenCalled()
  })

  it('getIdToken reddederse Authorization olmadan istek gider (hata fırlamaz)', async () => {
    getIdToken.mockRejectedValue(new Error('token yok'))
    mockAuth.currentUser = { getIdToken }

    await expect(apiFetch('/api/v1/health')).resolves.toEqual({ ok: true })
    expect(basliklar()['Authorization']).toBeUndefined()
  })

  it('import("./auth") reddederse hata yutulur: import denenir, currentUser hiç okunmaz, istek Authorization olmadan gider', async () => {
    // currentUser dolu + getIdToken çalışır durumda: fabrika patlamasaydı başlık kurulurdu.
    getIdToken.mockResolvedValue('tok-123')
    mockAuth.currentUser = { getIdToken }
    const authDenemesi = vi.fn()

    vi.resetModules()
    vi.doMock('./auth', () => {
      authDenemesi()
      throw new Error('auth modülü yok')
    })
    try {
      const { apiFetch: apiFetch2 } = await import('./api')
      const fetch2 = vi.fn().mockImplementation(() => Promise.resolve(basariliYanit()))
      vi.stubGlobal('fetch', fetch2)

      await expect(apiFetch2('/api/v1/health')).resolves.toEqual({ ok: true })

      expect(authDenemesi).toHaveBeenCalledTimes(1)
      expect(fetch2).toHaveBeenCalledTimes(1)
      expect(fetch2.mock.calls[0][1].headers['Authorization']).toBeUndefined()
      expect(getIdToken).not.toHaveBeenCalled()
    } finally {
      vi.doMock('./auth', () => ({ auth: mockAuth }))
      vi.resetModules()
    }
  })
})
