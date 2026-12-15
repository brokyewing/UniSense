// "İçeriği hazır" sinyali: reklam yalnız gerçek içeriği yüklenmiş sayfada istenir
// (yükleniyor / hata / bulunamadı ekranlarında reklam olmaz).
// Modül düzeyi küçük depo; AdRail useSyncExternalStore ile dinler.
import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { adScriptLoaded, adsConfigured } from './ads'

type AdsByGoogle = unknown[] & { requestNonPersonalizedAds?: number }

declare global {
  interface Window {
    adsbygoogle?: AdsByGoogle
  }
}

let contentPath: string | null = null
const listeners = new Set<() => void>()

// Bu yol ziyaretinde reklam isteyen bileşen (ray ya da yuva). Ray + yuva TOPLAMI yol başına 1 istek.
export type AdOwner = 'rail' | 'inline'
export type AdServed = { path: string; owner: AdOwner }
let served: AdServed | null = null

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
  // İçerik düştü ya da başka yola geçti: önceki yol ziyareti bitti, "istendi" kaydı da biter.
  if (served !== null && (next === null || served.path !== next)) served = null
  if (contentPath === next) return
  contentPath = next
  listeners.forEach((l) => l())
}

export function getAdServed(): AdServed | null {
  return served
}

// Bu yol ziyaretinde (kim olursa olsun) reklam istendi mi?
export function adServedAt(pathname: string): boolean {
  return served !== null && served.path === normalizeAdPath(pathname)
}

// Başka bileşen bu yol ziyaretinde zaten reklam istediyse true.
export function adServedByOther(s: AdServed | null, pathname: string, owner: AdOwner): boolean {
  return s !== null && s.path === normalizeAdPath(pathname) && s.owner !== owner
}

// Aynı <ins> için en fazla bir push (StrictMode çift effect'ine karşı).
const pushed = new WeakSet<Element>()

export function adPushed(ins: Element): boolean {
  return pushed.has(ins)
}

function loadAdScript(client: string) {
  if (adScriptLoaded()) return
  const s = document.createElement('script')
  s.async = true
  s.crossOrigin = 'anonymous'
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`
  document.head.appendChild(s)
}

/**
 * Ray ve yuvanın ORTAK reklam isteği: betik yükleme, kişiselleştirilmemiş istek ve push burada.
 * Bu yol ziyaretinde (ray + yuva toplamı) başka istek yapıldıysa hiçbir şey yapmaz ve false döner.
 * Çağıran, <ins>'in görünür olduğunu ve rızanın taze okunduğunu önceden doğrulamış olmalı.
 */
export function requestAd(client: string, ins: Element, pathname: string, owner: AdOwner): boolean {
  const path = normalizeAdPath(pathname)
  if (served !== null && served.path === path) return false
  served = { path, owner }
  pushed.add(ins)
  listeners.forEach((l) => l())
  loadAdScript(client)
  const q: AdsByGoogle = (window.adsbygoogle = window.adsbygoogle || [])
  q.requestNonPersonalizedAds = 1
  try {
    q.push({})
  } catch (e) {
    console.warn('[ads] reklam isteği başarısız:', e instanceof Error ? e.message : e)
  }
  return true
}

export function hasAdContent(pathname: string, current: string | null = contentPath): boolean {
  return current !== null && current === normalizeAdPath(pathname)
}

// SSR/prerender'da useLayoutEffect uyarı verir; sunucuda effect zaten çalışmaz.
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * Depo anlık görüntüsünü LAYOUT aşamasında dinleyen hook (useSyncExternalStore pasif efektte abone olur).
 * Sayfa sinyali (useAdContent) bir commit'in layout aşamasında ayarlandığında, aynı commit'te bağlanan yuva
 * zaten abonedir ve boyamadan önce eşzamanlı yeniden çizilir; AdRail ya da başka bir erken abone gerekmez.
 * `enabled` false ise abone olmaz (bayrak kapalıyken dinleyici kaydı yok).
 */
export function useAdStore<T>(getSnapshot: () => T, enabled = true): T {
  const [, force] = useReducer((n: number) => n + 1, 0)
  const value = getSnapshot()
  const rendered = useRef(value)
  // Ref render sırasında değil, commit'te güncellenir (abonelik efektinden önce çalışır).
  useIsoLayoutEffect(() => {
    rendered.current = value
  })
  useIsoLayoutEffect(() => {
    if (!enabled) return
    const check = () => {
      if (!Object.is(getSnapshot(), rendered.current)) force()
    }
    check()
    return subscribeAdContent(check)
  }, [getSnapshot, enabled])
  return value
}

// Tanılama (testler): şu an kayıtlı depo dinleyicisi sayısı.
export function adContentListenerCount(): number {
  return listeners.size
}

/**
 * Sayfa, güncel pathname için içeriği hazırsa işaretler; yol değişince / sayfa kapanınca kaldırır.
 * `ready` sonradan yanlış olsa da (ör. filtre yeniden yüklemesi) işaret AYNI yol ziyareti boyunca
 * kalır: reklamı kaldırıp yeniden istemek otomatik yenileme olur (answer/1346295).
 * Bayrak kapalıyken hiçbir şey yapmaz. Koşulsuz, sayfanın en üst düzeyinde çağır.
 */
export function useAdContent(ready: boolean): void {
  const { pathname } = useLocation()

  // Sinyal layout effect ile: yuva/ray içerikle AYNI karede boyanır (içerik sonradan aşağı kaymaz, CLS yok).
  useIsoLayoutEffect(() => {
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
