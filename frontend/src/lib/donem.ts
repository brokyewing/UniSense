// Tercih dönemi (pazarlama) yılı — TEK merkezden.
// Eylül'den itibaren siteler bir SONRAKİ yılın dönemini pazarlar
// (Eylül 2026'dan itibaren "2027 Tercih Dönemi"; kod `getMonth() >= 8` = Eylül). Build/çalışma anında hesaplanır;
// her deploy'da kendini günceller — yıllık elle string düzeltme gerekmez.
// NOT: VERİ yılları (taban puan "2025" gibi) buradan DEĞİL, API yanıtlarındaki
// yil/data_yili alanlarından gelir.
export const TERCIH_YILI = (() => {
  const d = new Date()
  return d.getMonth() >= 8 ? d.getFullYear() + 1 : d.getFullYear()
})()
