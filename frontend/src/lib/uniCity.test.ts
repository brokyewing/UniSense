import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  foldTr, slugify, safeHttpUrl, siralaUniversiteler, siralaProgramlar, ilVerisiKur,
} from '../../scripts/lib/uni-city.mjs'

describe('uni-city: fold_tr / slugify API (backend core/text.py) ile aynı', () => {
  it('Türkçe büyük/küçük harf ve aksan katlama', () => {
    expect(foldTr('İSTANBUL')).toBe('istanbul')
    expect(foldTr('IĞDIR')).toBe('igdir')
    expect(foldTr('Çanakkale')).toBe('canakkale')
    expect(foldTr('Şırnak')).toBe('sirnak')
    expect(foldTr('Hakkâri')).toBe('hakkari')
    expect(foldTr('Öğrenci')).toBe('ogrenci')
  })

  it('slugify: rehber/URL slug kuralları', () => {
    expect(slugify('Bilgisayar Programcılığı')).toBe('bilgisayar-programciligi')
    expect(slugify('İSTANBUL')).toBe('istanbul')
    expect(slugify('Iğdır')).toBe('igdir')
    expect(slugify('  Tıp (İngilizce) ')).toBe('tip-ingilizce')
  })

  it('safeHttpUrl: yalnız http/https, strip edilir', () => {
    expect(safeHttpUrl('  https://x.edu.tr ')).toBe('https://x.edu.tr')
    expect(safeHttpUrl('http://a.edu.tr')).toBe('http://a.edu.tr')
    expect(safeHttpUrl('ftp://x.edu.tr')).toBe('')
    expect(safeHttpUrl('javascript:alert(1)')).toBe('')
    expect(safeHttpUrl('www.x.edu.tr')).toBe('')
    expect(safeHttpUrl(null)).toBe('')
    expect(safeHttpUrl(undefined)).toBe('')
  })
})

describe('uni-city: üniversite sıralaması (-department_count, fold_tr(name))', () => {
  it('önce program sayısı azalan; eşitlikte fold_tr(name) artan (Türkçe harfler katlanır)', () => {
    const unis = [
      { code: 'z', name: 'Zonguldak Bülent Ecevit', department_count: 5 },
      { code: 'i', name: 'Iğdır Üniversitesi', department_count: 5 },
      { code: 'c', name: 'Çanakkale Onsekiz Mart', department_count: 5 },
      { code: 'k', name: 'Küçük Üniversite', department_count: 2 },
      { code: 'b', name: 'Büyük Üniversite', department_count: 9 },
    ]
    expect(siralaUniversiteler(unis).map((u) => u.code)).toEqual(['b', 'c', 'i', 'z', 'k'])
  })
})

describe('uni-city: program sıralaması (base_score None sona, eşitlikte orijinal sıra)', () => {
  it('None sona; 0 ve negatif puanlar None\'dan önce; eşitlerde sıra korunur', () => {
    const p = (code: string, score: number | null | undefined) => ({
      d: { code },
      r: score === undefined ? undefined : { base_score: score },
    })
    const list = [p('a', null), p('b', 400), p('c', 400), p('d', -5), p('e', 480), p('f', null), p('g', 0)]
    expect(siralaProgramlar(list).map((x) => x.d.code)).toEqual(['e', 'b', 'c', 'g', 'd', 'a', 'f'])
  })
})

describe('uni-city: ilVerisiKur API yanıtı biçimi', () => {
  const unis = [
    {
      code: 'u1', name: 'Zeta Üniversitesi', type: 'VAKIF', district: 'Merkez', founded_year: 1999,
      department_count: 3, accreditation: 'YÖKAK', website: ' https://zeta.edu.tr ',
    },
    {
      code: 'u2', name: 'Alfa Üniversitesi', type: 'DEVLET', district: 'Merkez', founded_year: 1970,
      department_count: 3, accreditation: '', website: 'ftp://alfa.edu.tr',
    },
  ]
  const depts = [
    { code: 'd1', name: 'Zeta Programı', group_name: 'Bilgisayar Mühendisliği', university_code: 'u1', score_type: 'SAY', scholarship: 'Burslu' },
    { code: 'd2', name: 'Alfa Programı', group_name: 'Tıp', university_code: 'u2', score_type: 'SAY', scholarship: '' },
    { code: 'd3', name: 'Sıralamasız', group_name: 'Hukuk', university_code: 'u2', score_type: 'EA', scholarship: '' },
    { code: 'd4', name: 'Eşit Program', group_name: 'Psikoloji', university_code: 'u1', score_type: 'EA', scholarship: '' },
  ]
  const rankByCode = new Map<string, any>([
    ['d1', { base_score: 420, base_rank: 1000, quota: 30 }],
    ['d2', { base_score: 500, base_rank: 500, quota: 10 }],
    ['d4', { base_score: 420, base_rank: 1200, quota: 20 }],
  ])
  const uniLookup = new Map<string, any>(unis.map((u) => [u.code, u]))

  it('üniversite/program sırası, website süzgeci, dept_slug ve sayılar', () => {
    const v = ilVerisiKur({
      slug: 'ornek', city: 'ÖRNEK', unis, depts, rankByCode, uniLookup,
      guideSlugs: new Set(['bilgisayar-muhendisligi']), dataYili: 2026,
    })

    expect(v.universities.map((u: any) => u.code)).toEqual(['u2', 'u1']) // eşitlikte fold: alfa < zeta
    expect(v.universities[0].website).toBe('') // ftp elendi
    expect(v.universities[1].website).toBe('https://zeta.edu.tr') // strip edildi
    expect(v).toMatchObject({
      slug: 'ornek', city: 'ÖRNEK', data_yili: 2026,
      uni_count: 2, devlet_count: 1, vakif_count: 1, total_programs: 4,
    })
    expect(v.top_programs.map((p: any) => p.department_code)).toEqual(['d2', 'd1', 'd4', 'd3'])
    expect(v.top_programs[1]).toEqual({
      department_code: 'd1',
      department_name: 'Bilgisayar Mühendisliği',
      dept_slug: 'bilgisayar-muhendisligi',
      university_name: 'Zeta Üniversitesi',
      university_type: 'VAKIF',
      score_type: 'SAY',
      base_score: 420,
      base_rank: 1000,
      quota: 30,
      scholarship: 'Burslu',
    })
    expect(v.top_programs[2].dept_slug).toBeNull() // rehberde yok
    expect(v.top_programs[3]).toMatchObject({ department_code: 'd3', base_score: null, base_rank: null, quota: null })
  })

  it('top_programs en fazla 40 kayıt döndürür', () => {
    const cok = Array.from({ length: 45 }, (_, i) => ({
      code: `p${i}`, name: `Program ${i}`, group_name: `Grup ${i}`, university_code: 'u1', score_type: 'SAY', scholarship: '',
    }))
    const ranks = new Map<string, any>(cok.map((d, i) => [d.code, { base_score: 100 + i, base_rank: 1000 - i, quota: i }]))
    const v = ilVerisiKur({
      slug: 'x', city: 'X', unis: [unis[0]], depts: cok, rankByCode: ranks, uniLookup,
      guideSlugs: new Set(), dataYili: null,
    })
    expect(v.top_programs).toHaveLength(40)
    expect(v.top_programs[0].department_code).toBe('p44')
    expect(v.total_programs).toBe(45)
  })
})

describe('uni-city: null alanlar Python `get(k, varsayılan)` gibi (None korunur)', () => {
  it('anahtar varsa null değer null döner; eksik anahtar varsayılanı alır', () => {
    const unis = [
      {
        code: 'u1', name: 'Alfa Üniversitesi', type: null, district: null, founded_year: null,
        department_count: null, accreditation: null, website: null,
      },
    ]
    const depts = [
      { code: 'd1', name: null, group_name: 'Tıp', university_code: 'u1', score_type: null, scholarship: null },
      { code: 'd2', group_name: null, name: 'Hukuk', university_code: 'u1', score_type: 'EA' },
    ]
    const v = ilVerisiKur({
      slug: 'x', city: 'X', unis, depts, rankByCode: new Map(),
      uniLookup: new Map(unis.map((u) => [u.code, u])), guideSlugs: new Set(), dataYili: null,
    })

    expect(v.universities[0]).toEqual({
      code: 'u1', name: 'Alfa Üniversitesi', type: null, district: null, founded_year: null,
      department_count: null, accreditation: null, website: '',
    })
    expect(v).toMatchObject({ uni_count: 1, devlet_count: 0, vakif_count: 0, total_programs: 2 })
    const [p1, p2] = v.top_programs
    expect(p1).toMatchObject({
      department_code: 'd1', department_name: 'Tıp', university_name: 'Alfa Üniversitesi',
      university_type: null, score_type: null, scholarship: null,
    })
    // group_name null → name'e düşer; eksik scholarship → varsayılan ""
    expect(p2).toMatchObject({ department_code: 'd2', department_name: 'Hukuk', scholarship: '' })
  })
})

describe('prerender veri kaynağı:', () => {
  it('prerender.mjs güncel departments.json okur, departments_slim.json\'a geri dönmez', () => {
    const src = readFileSync(resolve(process.cwd(), 'scripts/prerender.mjs'), 'utf-8')
    expect(src).toContain("'departments.json'")
    expect(src).not.toContain('departments_slim.json')
  })
})
