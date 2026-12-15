import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// /ozet/<slug> sayfalarının tek veri kaynağı (backend dosyayı olduğu gibi döndürür).
// jsdom ortamında import.meta.url file: şemasında olmadığından yol __dirname'den kurulur.
const data = JSON.parse(
  readFileSync(resolve(__dirname, '../../../backend/data/processed/ozet_kartlar.json'), 'utf-8'),
)
const kartlar: any[] = data.kartlar
const slugs = new Set<string>(kartlar.map((k) => k.slug))

describe('ozet_kartlar.json', () => {
  it('surum 2, 15 kart, benzersiz slug', () => {
    expect(data.surum).toBe(2)
    expect(kartlar).toHaveLength(15)
    expect(slugs.size).toBe(15)
  })

  it('mevcut alanlar dolu', () => {
    for (const k of kartlar) {
      for (const f of ['slug', 'ders', 'seviye', 'konu', 'baslik', 'ozet']) {
        expect(typeof k[f], `${k.slug}.${f}`).toBe('string')
        expect(k[f].length, `${k.slug}.${f}`).toBeGreaterThan(0)
      }
      expect(k.maddeler.length, k.slug).toBeGreaterThan(0)
    }
  })

  it('aciklama: 2-4 paragraf, her biri 200-600 karakter', () => {
    for (const k of kartlar) {
      expect(k.aciklama.length, k.slug).toBeGreaterThanOrEqual(2)
      expect(k.aciklama.length, k.slug).toBeLessThanOrEqual(4)
      for (const p of k.aciklama) {
        expect(p.length, `${k.slug}: ${p.slice(0, 30)}`).toBeGreaterThanOrEqual(200)
        expect(p.length, `${k.slug}: ${p.slice(0, 30)}`).toBeLessThanOrEqual(600)
      }
    }
  })

  it('ornekler: 2-3 örnek, soru/cozum/cevap dolu', () => {
    for (const k of kartlar) {
      expect(k.ornekler.length, k.slug).toBeGreaterThanOrEqual(2)
      expect(k.ornekler.length, k.slug).toBeLessThanOrEqual(3)
      for (const o of k.ornekler) {
        expect(o.soru.trim().length, k.slug).toBeGreaterThan(0)
        expect(o.cevap.trim().length, k.slug).toBeGreaterThan(0)
        expect(o.cozum.length, k.slug).toBeGreaterThanOrEqual(2)
        for (const s of o.cozum) expect(s.trim().length, k.slug).toBeGreaterThan(0)
      }
    }
  })

  it('sik_hatalar: 3-5 madde', () => {
    for (const k of kartlar) {
      expect(k.sik_hatalar.length, k.slug).toBeGreaterThanOrEqual(3)
      expect(k.sik_hatalar.length, k.slug).toBeLessThanOrEqual(5)
      for (const h of k.sik_hatalar) expect(h.trim().length, k.slug).toBeGreaterThan(0)
    }
  })

  it('ilgili: 2-3 geçerli slug, kendisi hariç, tekrarsız', () => {
    for (const k of kartlar) {
      expect(k.ilgili.length, k.slug).toBeGreaterThanOrEqual(2)
      expect(k.ilgili.length, k.slug).toBeLessThanOrEqual(3)
      expect(new Set(k.ilgili).size, k.slug).toBe(k.ilgili.length)
      for (const s of k.ilgili) {
        expect(slugs.has(s), `${k.slug} -> ${s}`).toBe(true)
        expect(s, k.slug).not.toBe(k.slug)
      }
    }
  })
})
