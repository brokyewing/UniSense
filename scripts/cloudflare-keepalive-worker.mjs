/**
 * UniSense Keep-Alive — Cloudflare Workers (Free, $0/ay)
 * Kurulum: Cloudflare Dashboard → Workers & Pages → Create Worker → kodu yapıştır.
 * Settings → Triggers → Cron Triggers → Add: `*/10 * * * *` (günde 144 / 100k kota).
 * İsteğe bağlı manuel tetikleme için worker URL'ine HTTP GET de atabilirsin.
 */
const HEALTH_URL = 'https://unisense-api.onrender.com/api/v1/health'

async function pingBackend() {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 50000)
  try {
    const res = await fetch(HEALTH_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { 'User-Agent': 'UniSense-KeepAlive-Worker/1.0' },
    })
    return { ok: res.ok, status: res.status }
  } finally {
    clearTimeout(timer)
  }
}

export default {
  async scheduled(_event, _env, ctx) {
    ctx.waitUntil(pingBackend().catch(() => {}))
  },
  async fetch() {
    const result = await pingBackend().catch((e) => ({ ok: false, error: String(e) }))
    return Response.json(result, { status: result.ok ? 200 : 502 })
  },
}
