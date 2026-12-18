import { inject } from '@vercel/analytics'
import { start } from './lib/bootstrap'
import './index.css'

inject()

start(document.getElementById('root')!)

// PWA service worker - sadece production (dev'de HMR'ı bozmasın)
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {})
  })
}
