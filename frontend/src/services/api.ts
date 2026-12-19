/**
 * API Service — Backend ile iletişim.
 * lib/api.js'nin temizlenmiş / genişletilmiş hali.
 */

export const API_BASE: string = import.meta.env.VITE_API_URL || ''

if (!API_BASE && import.meta.env.PROD) {
  console.error('UniSense: VITE_API_URL tanımlı değil! API çağrıları kendi origin\'ine gidecek.')
}

export class ApiError extends Error {
  status: number
  /** Sunucunun `{"error": {"code": ...}}` gövdesindeki kod (yoksa undefined). */
  code?: string
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
  }
}

/** `{"error": {"code": "..."}}` gövdesinden kodu güvenle çıkarır. */
function errorCodeOf(body: any): string | undefined {
  const c = body?.error?.code
  return typeof c === 'string' && c ? c : undefined
}

async function authHeaders(token?: string): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token !== undefined) {
    // Hesap silme gibi tek kullanımlık akışlar token'ı doğruladıkları user'dan alır;
    // kontrol ile gönderim arasında currentUser değişse bile bu token kullanılır.
    headers['Authorization'] = `Bearer ${token}`
  } else {
    // IE-041: `./auth` (ve Firebase) tembel yüklenir — açılış kritik yolu beklemez.
    let mod: typeof import('./auth') | null = null
    try {
      mod = await import('./auth')
    } catch { /* auth modülü yüklenemezse anonim dene */ }
    const currentUser = mod?.auth?.currentUser
    if (currentUser) {
      try {
        const t = await currentUser.getIdToken()
        headers['Authorization'] = `Bearer ${t}`
      } catch { /* token alınamazsa anonim dene */ }
    }
  }
  return headers
}

const RETRYABLE_STATUSES = new Set([502, 503, 504])

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'))
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(t)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

export async function apiFetch(
  path: string,
  options: {
    method?: string
    body?: unknown
    signal?: AbortSignal
    timeout?: number
    retries?: number
    retryDelayMs?: number
    /** Verilirse Authorization bu token ile kurulur; currentUser'a bakılmaz. */
    token?: string
  } = {},
): Promise<any> {
  const {
    method = 'GET',
    body,
    signal,
    timeout = 65000,
    retries = path.startsWith('/api/v1/push/') ? 0 : 2,
    retryDelayMs = 1500,
    token,
  } = options
  const controller = new AbortController()
  const id = setTimeout(() => controller.abort(), timeout)
  const finalSignal = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal

  try {
    const headers = await authHeaders(token)
    const payload = body !== undefined ? JSON.stringify(body) : undefined

    for (let attempt = 0; ; attempt++) {
      let res: Response
      try {
        res = await fetch(`${API_BASE}${path}`, {
          method, headers, body: payload, signal: finalSignal,
        })
      } catch (e: any) {
        if (e?.name === 'AbortError' || finalSignal.aborted) {
          throw new ApiError('İstek zaman aşımına uğradı.', 408)
        }
        if (e instanceof TypeError && attempt < retries) {
          await sleepWithAbort(retryDelayMs * (attempt + 1), finalSignal)
          continue
        }
        throw e
      }

      if (RETRYABLE_STATUSES.has(res.status) && attempt < retries) {
        await sleepWithAbort(retryDelayMs * (attempt + 1), finalSignal)
        continue
      }

      if (res.status === 401) {
        let body401: unknown = null
        try { body401 = await res.json() } catch { /* gövde JSON değil */ }
        throw new ApiError('Bu özellik için giriş yapmalısın.', 401, errorCodeOf(body401))
      }
      if (res.status === 429) throw new ApiError('Çok fazla istek gönderildi — biraz bekleyip tekrar dene.', 429)
      if (!res.ok) {
        const errBody = await res.json().catch(() => null)
        let msg = `API ${res.status} — backend çalışıyor mu? (${API_BASE || 'localhost:8002'})`
        if (errBody && typeof errBody.detail === 'string' && errBody.detail.trim()) {
          msg = errBody.detail
        } else if (errBody && Array.isArray(errBody.detail) && errBody.detail.length > 0) {
          const joined = errBody.detail
            .map((d: any) => (d && typeof d.msg === 'string' ? d.msg : ''))
            .filter(Boolean)
            .join('; ')
          if (joined) msg = joined
        }
        throw new ApiError(msg, res.status, errorCodeOf(errBody))
      }
      return res.json()
    }
  } catch (e: any) {
    if (e?.name === 'AbortError') throw new ApiError('İstek zaman aşımına uğradı.', 408)
    throw e
  } finally {
    clearTimeout(id)
  }
}

// === Convenience methods ===
export const api = {
  health: () => apiFetch('/api/v1/health'),
  ask: (query: string, options: Record<string, unknown> = {}) => apiFetch('/api/v1/ask', {
    method: 'POST', body: { query, top_k: 12, ...options },
  }),
  recommend: (payload: unknown) => apiFetch('/api/v1/recommend', { method: 'POST', body: payload }),
  programsLookup: (codes: string[]) => apiFetch('/api/v1/programs/lookup', { method: 'POST', body: { codes } }),
  preferencesResolve: (payload: { sinav: string; codes?: string[]; query?: string }) =>
    apiFetch('/api/v1/preferences/resolve', { method: 'POST', body: payload }),
  dgsPrograms: (params: unknown) => apiFetch('/api/v1/dgs/programlar', { method: 'POST', body: params }),
  dgsGecis: (onlisans: unknown) => apiFetch('/api/v1/dgs/gecis', { method: 'POST', body: { onlisans } }),
  kpssKadrolar: (params: unknown) => apiFetch('/api/v1/kpss/kadrolar', { method: 'POST', body: params }),
  konular: (sinav: string) => apiFetch(`/api/v1/konular?sinav=${sinav}`),
  takvim: () => apiFetch('/api/v1/takvim'),
  scholarshipList: (params: Record<string, unknown> = {}) => {
    const qs = new URLSearchParams()
    if (params.year) qs.set('year', String(params.year))
    if (params.university) qs.set('university', String(params.university))
    if (params.department) qs.set('department', String(params.department))
    if (params.type) qs.set('type_filter', String(params.type))
    return apiFetch(`/api/v1/scholarship/list?${qs.toString()}`)
  },
  scholarshipByProgram: (code: string) => apiFetch(`/api/v1/scholarship/program/${code}`),
  scholarshipYears: () => apiFetch('/api/v1/scholarship/years'),
  employmentList: (params: Record<string, unknown> = {}) => {
    const qs = new URLSearchParams()
    if (params.year) qs.set('year', String(params.year))
    if (params.department) qs.set('department', String(params.department))
    return apiFetch(`/api/v1/employment/list?${qs.toString()}`)
  },
  employmentByProgram: (code: string) => apiFetch(`/api/v1/employment/program/${code}`),
  employmentYears: () => apiFetch('/api/v1/employment/years'),
  // Push notifications (backend endpoints - require Firebase Admin SDK)
  pushSend: () => apiFetch('/api/v1/push/send', { method: 'POST' }),
  pushExamReminder: () => apiFetch('/api/v1/push/exam-reminder', { method: 'POST' }),
  pushStreakReminder: () => apiFetch('/api/v1/push/streak-reminder', { method: 'POST' }),
}

export default api