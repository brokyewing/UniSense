import { describe, it, expect, vi, afterEach } from 'vitest'
import { ApiError, API_BASE, apiFetch } from './api'

describe('api', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('should export ApiError class', () => {
    const err = new ApiError('test', 404)
    expect(err).toBeInstanceOf(Error)
    expect(err.message).toBe('test')
    expect(err.status).toBe(404)
    expect(err.name).toBe('ApiError')
  })

  it('should export API_BASE', () => {
    expect(typeof API_BASE).toBe('string')
  })

  it('retries 503 and 502 responses until 200', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiFetch('/api/v1/takvim', { retryDelayMs: 5 })
    expect(res).toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('retries transient TypeError network failures until 200', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: 'ok' }), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const res = await apiFetch('/api/v1/health', { retryDelayMs: 5 })
    expect(res).toEqual({ status: 'ok' })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not retry 401 or 404 client errors', async () => {
    const fetch401 = vi.fn().mockResolvedValue(new Response(null, { status: 401 }))
    vi.stubGlobal('fetch', fetch401)
    await expect(apiFetch('/api/v1/ask', { retryDelayMs: 5 })).rejects.toMatchObject({ status: 401 })
    expect(fetch401).toHaveBeenCalledTimes(1)

    const fetch404 = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: 'Bulunamadı' }), { status: 404 }),
    )
    vi.stubGlobal('fetch', fetch404)
    await expect(apiFetch('/api/v1/bolum/yok', { retryDelayMs: 5 })).rejects.toMatchObject({
      status: 404,
      message: 'Bulunamadı',
    })
    expect(fetch404).toHaveBeenCalledTimes(1)
  })

  it('defaults to zero retries for /api/v1/push/ endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 503 }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      apiFetch('/api/v1/push/send', { method: 'POST', retryDelayMs: 5 }),
    ).rejects.toMatchObject({ status: 503 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('throws 408 ApiError when request timeout expires', async () => {
    const fetchMock = vi.fn((_url, init) => new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => {
        reject(new DOMException('Aborted', 'AbortError'))
      }, { once: true })
    }))
    vi.stubGlobal('fetch', fetchMock)

    await expect(apiFetch('/api/v1/health', { timeout: 20, retryDelayMs: 5 })).rejects.toMatchObject({
      name: 'ApiError',
      status: 408,
    })
  })
})