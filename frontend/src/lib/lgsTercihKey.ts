// IE-046: saf yardımcı — firestore-prefs.ts'ten buraya taşındı (tek kaynak).
// Sayfa parçalarının firebase'i çekmemesi için firestore-prefs bu modülü re-export eder.
export function lgsTercihKey(lise: any): string {
  const raw = `${lise.okul || ''}-${lise.ilce || ''}-${lise.dil || ''}-${lise.yuzdelik ?? ''}`
  return raw.replace(/İ/g, 'i').replace(/I/g, 'i').toLowerCase()
    .replace(/[çğıöşü]/g, (c: string) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' }[c] || c))
    .replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '').slice(0, 200) || 'lise'
}
