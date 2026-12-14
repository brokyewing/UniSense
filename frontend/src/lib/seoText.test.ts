import { describe, it, expect } from 'vitest'
import {
  SEO_DESC_MAX, SEO_TITLE_MAX, bolumTitle, cityUniTitle, clampDesc, lgsCityTitle, vsTitle, ilAdiFromSlug,
} from './seoTitle'
import { trTitleCase } from './trFormat'

describe('clampDesc', () => {
  it('155 karakter veya altını olduğu gibi bırakır', () => {
    const s = 'a'.repeat(SEO_DESC_MAX)
    expect(clampDesc(s)).toBe(s)
  })

  it('uzun açıklamayı kelime sınırında kısaltır ve 155\'i aşmaz', () => {
    const s = Array.from({ length: 60 }, (_, i) => `kelime${i}`).join(' ')
    const out = clampDesc(s)
    expect(out.length).toBeLessThanOrEqual(SEO_DESC_MAX)
    expect(out.endsWith('…')).toBe(true)
    expect(s.startsWith(out.slice(0, -1))).toBe(true)
    expect(out).not.toMatch(/\s…$/)
  })
})

describe('yıl markadan önce (yıllı markasız aday, yılsız markalı adaydan önce)', () => {
  it('bölüm: "Taban Puanları" yıldan önce gelir; hiçbir ek sığmazsa ad + yıl', () => {
    // Yıllı adaylar sığmıyor, "… Taban Puanları" (59 karakter) sığıyor → anahtar kelime korunur.
    expect(bolumTitle('Elektrik Enerjisi Üretim, İletim ve Dağıtımı', 2027))
      .toBe('Elektrik Enerjisi Üretim, İletim ve Dağıtımı Taban Puanları')
    // Hiçbir puan eki sığmıyor → yalın ad yerine ad + yıl.
    const t = bolumTitle('Çevre Sağlığı ve Çevresel Risk Yönetimi Teknikerliği', 2027)
    expect(t).toBe('Çevre Sağlığı ve Çevresel Risk Yönetimi Teknikerliği 2027')
    expect(t.length).toBeLessThanOrEqual(SEO_TITLE_MAX)
  })

  it('vs: soru + yıl markasız, "A vs B | UniSense" yılsız markalıdan önce gelir', () => {
    const a = 'Rehberlik ve Psikolojik Danışmanlık'
    expect(vsTitle(a, 'Psikoloji', 2027, `${a} mı Psikoloji mi?`))
      .toBe('Rehberlik ve Psikolojik Danışmanlık mı Psikoloji mi? 2027')
  })

  it('şehir: marka sığmazsa yıl markasız adayda korunur (yılsız markalıya düşmez)', () => {
    const il = 'A'.repeat(35)
    expect(cityUniTitle(il, 2027)).toBe(`${il} Üniversiteleri 2027`)
    expect(lgsCityTitle(il, 2027)).toBe(`${il} Lise Taban Puanları 2027`)
  })
})

describe('ilAdiFromSlug', () => {
  it('Türkçe harfli ili TR_ILLER eşlemesinden üretir', () => {
    expect(trTitleCase(ilAdiFromSlug('adiyaman'))).toBe('Adıyaman')
    expect(trTitleCase(ilAdiFromSlug('sanliurfa'))).toBe('Şanlıurfa')
  })

  it('listede olmayan slug\'ı olduğu gibi döndürür', () => {
    expect(ilAdiFromSlug('kibris')).toBe('kibris')
  })
})
