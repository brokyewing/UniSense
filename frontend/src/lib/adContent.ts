// "İçeriği hazır" sinyali: reklam yalnız gerçek içeriği yüklenmiş sayfada istenir
// (yükleniyor / hata / bulunamadı ekranlarında reklam olmaz).
// Modül düzeyi küçük depo; AdRail useSyncExternalStore ile dinler.
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { adsConfigured } from './ads'

let contentPath: string | null = null
const listeners = new Set<() => void>()

export function normalizeAdPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') || '/' : pathname
}

export function subscribeAdContent(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getAdContentPath(): string | null {
  return contentPath
}

// Dışa açık: testler ve sayfa dışı kaynaklar için. Sayfalar useAdContent kullanır.
export function setAdContentPath(next: string | null) {
  if (contentPath === next) return
  contentPath = next
  listeners.forEach((l) => l())
}

export function hasAdContent(pathname: string, current: string | null = contentPath): boolean {
  return current !== null && current === normalizeAdPath(pathname)
}

/**
 * Sayfa, güncel pathname için içeriği hazırsa işaretler; yol değişince / sayfa kapanınca kaldırır.
 * `ready` sonradan yanlış olsa da (ör. filtre yeniden yüklemesi) işaret AYNI yol ziyareti boyunca
 * kalır: reklamı kaldırıp yeniden istemek otomatik yenileme olur (answer/1346295).
 * Bayrak kapalıyken hiçbir şey yapmaz. Koşulsuz, sayfanın en üst düzeyinde çağır.
 */
export function useAdContent(ready: boolean): void {
  const { pathname } = useLocation()

  useEffect(() => {
    if (!adsConfigured() || !ready) return
    setAdContentPath(normalizeAdPath(pathname))
  }, [ready, pathname])

  useEffect(() => {
    if (!adsConfigured()) return
    const p = normalizeAdPath(pathname)
    return () => {
      if (contentPath === p) setAdContentPath(null)
    }
  }, [pathname])
}
