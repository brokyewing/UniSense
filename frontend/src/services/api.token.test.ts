// IE-042: apiFetch'e `token` parametresi verilirse `./auth` modülü HİÇ yüklenmez
// (import denemesi bile olmaz); istek Authorization: Bearer <token> ile gider.
import { describe, it, expect, vi, afterEach } from 'vitest'

// Modül yüklenirse patlar + sayacı artırır: token yolunda bu fabrika hiç çağrılmamalı.
const authDenemesi = vi.hoisted(() => vi.fn())
vi.mock('./auth', () => {
  authDenemesi()
  throw new Error('auth modülü yüklenmemeliydi')
})

import { apiFetch } from './api'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('apiFetch: token parametresi (IE-042)', () => {
  it('token verilince ./auth hiç yüklenmez, istek Bearer token ile gider', async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/api/v1/health', { token: 'elle-token' })).resolves.toEqual({ ok: true })

    expect(authDenemesi).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][1].headers['Authorization']).toBe('Bearer elle-token')
  })
})
