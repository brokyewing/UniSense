import { describe, it, expect } from 'vitest'
import { bolumTitle, cityUniTitle, cutAtWord, fitTitle, lgsCityTitle, ozetTitle, vsTitle } from './seoTitle'

const yasak = /[\s|—–\-&(,]$/

describe('bolumTitle', () => {
  it('yılı markadan önce korur (sığdığında tam merdiven)', () => {
    expect(bolumTitle('Tıp', 2027)).toBe('Tıp Taban Puanları ve Sıralaması 2027 | UniSense')
    expect(bolumTitle('Bilgisayar Mühendisliği', 2027)).toBe('Bilgisayar Mühendisliği Taban Puanları 2027 | UniSense')
  })

  it('marka sığmazsa yıllı ve markasız adayı seçer', () => {
    expect(bolumTitle('Almanca Mütercim ve Tercümanlık', 2027)).toBe('Almanca Mütercim ve Tercümanlık Taban Puanları 2027')
  })

  it('puan eki sığmayan uzun adlarda eki bırakıp adı yılla tam verir (asılı "Taban" yok)', () => {
    expect(bolumTitle('Bilgisayar ve Öğretim Teknolojileri Öğretmenliği', 2027))
      .toBe('Bilgisayar ve Öğretim Teknolojileri Öğretmenliği 2027')
    expect(bolumTitle('Çevresel Ölçüm ve İzleme Sistemleri Teknikerliği', 2027))
      .toBe('Çevresel Ölçüm ve İzleme Sistemleri Teknikerliği 2027')
  })

  it('"Taban Puanları" sığmazsa "Puanları <yıl>" basamağını dener', () => {
    expect(bolumTitle('Tarım Makineleri ve Teknolojileri Mühendisliği', 2027))
      .toBe('Tarım Makineleri ve Teknolojileri Mühendisliği Puanları 2027')
  })

  it('hiçbir aday sığmazsa kelime sınırında keser; yarım marka ve asılı ayraç bırakmaz', () => {
    const name = 'Sağlık Yönetimi ve Hastane İşletmeciliği Bilgisayar Destekli Tasarım Teknolojileri'
    const t = bolumTitle(name, 2027)
    expect(t).toBe('Sağlık Yönetimi ve Hastane İşletmeciliği Bilgisayar Destekli')
    expect(t.length).toBeLessThanOrEqual(60)
    expect(t).not.toMatch(/\|/)
    expect(t).not.toMatch(yasak)
  })
})

describe('ozetTitle', () => {
  it('kısa başlığı tam marka ile döndürür', () => {
    expect(ozetTitle('Türev', 'Matematik')).toBe('Türev — Matematik Formül Özeti | UniSense')
  })

  it('uzun başlıkta marka/ders düşer, kesilmiş başlık ≤60 ve yarım markasız', () => {
    const baslik = 'Analitik Geometride Düzlemde Doğrunun Denklemi ve Eğim Hesaplamalarının Tüm Ayrıntıları'
    const t = ozetTitle(baslik, 'Matematik')
    expect(t.length).toBeLessThanOrEqual(60)
    expect(t).not.toMatch(/\|/)
    expect(t).not.toMatch(yasak)
    expect(baslik.startsWith(t)).toBe(true)
  })
})

describe('vsTitle', () => {
  it('yılı korur', () => {
    expect(vsTitle('Tıp', 'Diş Hekimliği', 2027, 'Tıp mı Diş Hekimliği mi?'))
      .toBe('Tıp mı Diş Hekimliği mi? 2027 | UniSense')
  })
})

describe('şehir sayfaları', () => {
  it('üniversite başlığı yılı korur', () => {
    expect(cityUniTitle('Ankara', 2027)).toBe('Ankara Üniversiteleri ve Taban Puanları 2027 | UniSense')
  })

  it('LGS il başlığı en az bir yıllı aday döndürür', () => {
    expect(lgsCityTitle('Ankara', 2027)).toBe('Ankara Lise Taban Puanları & Yüzdelik 2027 | UniSense')
  })
})

describe('fitTitle / cutAtWord', () => {
  it('kelime ortasında kesmez ve sondaki ayracı temizler', () => {
    expect(cutAtWord('ab — cdefghijk', 6)).toBe('ab')
  })

  it('kesme sonunda kalan asılı "Taban", "ve", "vs", "ile" kelimelerini tekrarlı atar', () => {
    expect(cutAtWord('Alfa Beta ve Gama', 12)).toBe('Alfa Beta')
    expect(cutAtWord('Alfa Beta Taban Gama', 16)).toBe('Alfa Beta')
    expect(cutAtWord('Alfa vs Beta Gama', 10)).toBe('Alfa')
    expect(cutAtWord('Alfa ile ve Beta Gama', 14)).toBe('Alfa')
    for (const t of [cutAtWord('Alfa Beta ve Gama', 12), cutAtWord('Alfa vs Beta Gama', 10)]) {
      expect(t).not.toMatch(/\s(ve|vs|Taban|ile)$/)
    }
  })

  it('hiçbir aday sığmazsa son adaydan marka çıkarıp keser', () => {
    expect(fitTitle(['ab — cdefghijk | UniSense'], 6)).toBe('ab')
  })

  it('sığan ilk adayı olduğu gibi döndürür', () => {
    expect(fitTitle(['çok uzun aday metni burada', 'kısa'], 10)).toBe('kısa')
  })
})
