import { describe, it, expect } from 'vitest'
import { ilFold, ilKanonik, normIlAdi, trIcerir, normPuanTuru } from './trFormat'

describe('ilKanonik / ilFold', () => {
  it('eski/hatalı yazımlar kanonik il adına çevrilir', () => {
    expect(ilKanonik('IZMIR')).toBe('İZMİR')
    expect(ilKanonik('KIRKLARELI')).toBe('KIRKLARELİ')
    expect(ilKanonik('KILIS')).toBe('KİLİS')
    expect(ilKanonik('İSTANBUL')).toBe('İSTANBUL')
    expect(ilKanonik('ISPARTA')).toBe('ISPARTA')
    expect(ilKanonik('IGDIR')).toBe('IGDIR') // Ğ katlanmaz → eşleşmez, aynen döner
  })
  it('tanınmayan değer aynen döner', () => {
    expect(ilKanonik('LEFKOŞA')).toBe('LEFKOŞA')
    expect(ilKanonik('xyz')).toBe('xyz')
    expect(ilKanonik('')).toBe('')
  })
  it('ilFold İ ve I\'yı birleştirir', () => {
    expect(ilFold('izmir')).toBe('IZMIR')
    expect(ilFold('İzmir')).toBe('IZMIR')
  })
})

describe('normIlAdi', () => {
  it('kırpar, Türkçe büyütür, bilinen ili kanonikleştirir', () => {
    expect(normIlAdi('  izmir ')).toBe('İZMİR')
    expect(normIlAdi('istanbul')).toBe('İSTANBUL')
    expect(normIlAdi('kilis')).toBe('KİLİS')
    expect(normIlAdi('ığdır')).toBe('IĞDIR')
    expect(normIlAdi('Izmir')).toBe('İZMİR')
    expect(normIlAdi('isparta')).toBe('ISPARTA') // tr büyütme İSPARTA verir; kanonik ISPARTA
  })
  it('tanınmayan şehir Türkçe büyütülür (ASCII I\'ya düşmez)', () => {
    expect(normIlAdi('iskenderun')).toBe('İSKENDERUN')
    expect(normIlAdi('')).toBe('')
    expect(normIlAdi(null)).toBe('')
  })
})

describe('trIcerir (burs/ücret rozetleri)', () => {
  const burs = (v: unknown) => trIcerir(v, 'burslu', 'ücretsiz')
  const ucret = (v: unknown) => trIcerir(v, 'ücretli', 'paralı')
  it('büyük harfli Türkçe veri eşleşir', () => {
    expect(burs('ÜCRETSİZ')).toBe(true)
    expect(burs('ÜCRETSIZ')).toBe(true) // ASCII I ile yazılmış
    expect(burs('BURSLU')).toBe(true)
    expect(ucret('ÜCRETLİ')).toBe(true)
    expect(ucret('PARALI')).toBe(true)
    expect(ucret('PARALİ')).toBe(true)
  })
  it('bugünkü veri biçimleri aynı sonucu verir', () => {
    expect(burs('Burslu')).toBe(true)
    expect(burs('Ücretsiz')).toBe(true)
    expect(ucret('Ücretli')).toBe(true)
    expect(ucret('Paralı')).toBe(true)
    expect(burs('%50 İndirimli')).toBe(false)
    expect(ucret('%50 İndirimli')).toBe(false)
    expect(burs('Ücretli')).toBe(false)
    expect(ucret('Burslu')).toBe(false)
  })
  it('boş değerler false', () => {
    expect(burs(null)).toBe(false)
    expect(burs(undefined)).toBe(false)
    expect(burs('')).toBe(false)
  })
  it('Universiteler deseni: "burs" kökü', () => {
    expect(trIcerir('%50 BURSLU', 'burs', 'ücretsiz')).toBe(true)
    expect(trIcerir('%25 İndirimli', 'burs', 'ücretsiz')).toBe(false)
  })
})
describe('normPuanTuru: tam adlar', () => {
  it('sayısal/eşit ağırlık/sözel/yabancı dil (ASCII dahil)', () => {
    for (const s of ['sayısal', 'Sayisal', 'SAYISAL']) expect(normPuanTuru(s)).toBe('SAY')
    for (const s of ['eşit ağırlık', 'Esit Agirlik', 'EŞİT AĞIRLIK']) expect(normPuanTuru(s)).toBe('EA')
    for (const s of ['sözel', 'Sozel']) expect(normPuanTuru(s)).toBe('SÖZ')
    for (const s of ['dil', 'yabancı dil', 'Yabanci Dil']) expect(normPuanTuru(s)).toBe('DİL')
  })
})
