// IE-041: Firebase Auth açılış kritik yolundan çıktı — kaynak koruması.
// AuthContext ve api `@/services/auth`ı yalnız dinamik `import()` ile yükler;
// bootstrap/App grafiği `firebase/*`ı statik import etmez.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const oku = (yol: string) => readFileSync(resolve(process.cwd(), yol), 'utf-8')

/**
 * Statik değer import/export kaynakları; `import type` muaf (tip importu derlemede silinir).
 * İfade başı `satır başı` ya da `;` olabilir (aynı satırda iki import yazılabilsin).
 */
function statikKaynaklar(kaynak: string): string[] {
  const sonuc: string[] = []
  const re = /(?:^|[;\n])[ \t]*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gm
  for (const m of kaynak.matchAll(re)) sonuc.push(m[1])
  return sonuc
}

const YASAK_AUTH = (k: string) =>
  k === '@/services/auth' || k === './auth' || k === './services/auth' || k === '../services/auth'

/** Çalışma zamanı dinamik importu (`typeof import(...)` tip ifadesi değil). */
const dinamikAuth = (modul: string) =>
  new RegExp(`(?<!typeof\\s)import\\(\\s*['"]${modul.replace(/[/@.]/g, '\\$&')}['"]\\s*\\)`)

describe('kritik yol: Firebase/auth statik import edilmez (IE-041)', () => {
  it('AuthContext.tsx: @/services/auth ve firebase/* statik değer importu yok; çalışma zamanı dinamik import var', () => {
    const src = oku('src/contexts/AuthContext.tsx')
    const kaynaklar = statikKaynaklar(src)
    expect(kaynaklar.filter((k) => YASAK_AUTH(k) || k.startsWith('firebase/'))).toEqual([])
    expect(src).toMatch(dinamikAuth('@/services/auth'))
  })

  it('api.ts: ./auth statik importu yok; çalışma zamanı dinamik import var', () => {
    const src = oku('src/services/api.ts')
    const kaynaklar = statikKaynaklar(src)
    expect(kaynaklar.filter((k) => YASAK_AUTH(k) || k.startsWith('firebase/'))).toEqual([])
    expect(src).toMatch(dinamikAuth('./auth'))
  })

  it('bootstrap.tsx ve App.tsx: firebase/* statik importu yok', () => {
    for (const yol of ['src/lib/bootstrap.tsx', 'src/App.tsx']) {
      const kaynaklar = statikKaynaklar(oku(yol))
      expect(kaynaklar.filter((k) => k.startsWith('firebase/'))).toEqual([])
    }
  })

  it('kaynak ayrıştırıcı: göreli ../services/auth ve aynı satırdaki ikinci import yakalanır', () => {
    expect(statikKaynaklar(`import { watchAuth } from '../services/auth'`)).toEqual(['../services/auth'])
    expect(statikKaynaklar(`import a from 'a'; import { b } from '../services/auth'`)).toEqual(['a', '../services/auth'])
    expect(statikKaynaklar(`import type { User } from 'firebase/auth'`)).toEqual([])
  })
})

describe('sayfa parçaları: hooks.ts Firestore statik import etmez (IE-044)', () => {
  it('hooks.ts: firestore-* ve firebase/* statik importu yok; modüller dinamik import() ile yüklenir', () => {
    const src = oku('src/services/hooks.ts')
    const kaynaklar = statikKaynaklar(src)
    const yasak = (k: string) =>
      /^(?:\.\/|@\/services\/)firestore-(?:prefs|study|plan|push|core)$/.test(k) || k.startsWith('firebase/')
    expect(kaynaklar.filter(yasak)).toEqual([])
    for (const modul of ['prefs', 'study', 'plan', 'push', 'core']) {
      expect(src).toMatch(dinamikAuth(`./firestore-${modul}`))
    }
  })
})

describe('kritik yol: anasayfa Firebase statik import etmez (IE-043)', () => {
  it('Home.tsx: StreakBadge/firestore-plan/firebase statik importu yok; StreakBadge lazy; kendi Suspense sınırı var', () => {
    const src = oku('src/pages/Home.tsx')
    const kaynaklar = statikKaynaklar(src)
    const yasak = (k: string) =>
      k === '../components/StreakBadge' || k.startsWith('firebase/') || k === '@/services/firestore-plan'
    expect(kaynaklar.filter(yasak)).toEqual([])
    expect(src).toMatch(dinamikAuth('../components/StreakBadge'))
    expect(src).toContain('<Suspense')
  })
})

describe('sayfa parçaları: bileşenler/sayfalar Firestore statik import etmez (IE-045)', () => {
  it('ChatSidebar/PushOptIn/Search/HesapSilmeKarti/Recommend/Calisma: statik firestore/auth/hesapSilme yok; dinamik import ve lazy sınırları var', () => {
    // ChatSidebar, PushOptIn, Search: firestore-push yalnız dinamik import()
    for (const yol of ['src/components/ChatSidebar.tsx', 'src/components/PushOptIn.tsx', 'src/pages/Search.tsx']) {
      const src = oku(yol)
      const yasak = (k: string) => k === '@/services/firestore-push' || k.startsWith('firebase/')
      expect(statikKaynaklar(src).filter(yasak), yol).toEqual([])
      expect(src, yol).toMatch(dinamikAuth('@/services/firestore-push'))
    }

    // HesapSilmeKarti: auth ve hesapSilme statik değil; getAuthProvider saf lib/authProvider'dan (IE-046)
    const hesap = oku('src/components/HesapSilmeKarti.tsx')
    const hesapYasak = (k: string) =>
      k === '@/services/auth' || k === '@/services/hesapSilme' || k.startsWith('firebase/')
    expect(statikKaynaklar(hesap).filter(hesapYasak)).toEqual([])
    expect(statikKaynaklar(hesap)).toContain('../lib/authProvider')
    expect(hesap).toMatch(dinamikAuth('@/services/hesapSilme'))

    // Recommend: LGS/TusDus lazy + kendi Suspense sınırı
    const recommend = oku('src/pages/Recommend.tsx')
    expect(statikKaynaklar(recommend).filter((k) => k === './LGS' || k === './TusDus')).toEqual([])
    expect(recommend).toContain('lazy(')
    expect(recommend).toMatch(dinamikAuth('./LGS'))
    expect(recommend).toMatch(dinamikAuth('./TusDus'))
    expect(recommend).toContain('<Suspense')

    // Calisma: alt sayfalar ve PushOptIn lazy + Suspense sınırı
    const calisma = oku('src/pages/Calisma.tsx')
    const calismaModuller = ['./Konular', './Deneme', './Planim', './Ozetler', './Notlar', './Pano', '../components/PushOptIn']
    expect(statikKaynaklar(calisma).filter((k) => calismaModuller.includes(k))).toEqual([])
    for (const modul of calismaModuller) {
      expect(calisma, modul).toMatch(dinamikAuth(modul))
    }
    expect(calisma).toContain('lazy(')
    expect(calisma).toContain('<Suspense')
  })
})

describe('sayfa parçaları: kalan sayfalar Firestore/auth statik import etmez (IE-046)', () => {
  it('TercihList/Siralama/Profile/LGS/TusDus/Deneme/Notlar/Pano: statik firestore/auth yok; dinamik import() var; saf yardımcılar lib\'de', () => {
    // TercihList: prefs ve core yalnız dinamik import() (import type { User } from 'firebase/auth' muaf)
    const tercih = oku('src/pages/TercihList.tsx')
    const tercihYasak = (k: string) =>
      k === '@/services/firestore-prefs' || k === '@/services/firestore-core' || k.startsWith('firebase/')
    expect(statikKaynaklar(tercih).filter(tercihYasak)).toEqual([])
    expect(tercih).toMatch(dinamikAuth('@/services/firestore-prefs'))
    expect(tercih).toMatch(dinamikAuth('@/services/firestore-core'))

    // Siralama: firestore-plan yalnız dinamik import()
    const siralama = oku('src/pages/Siralama.tsx')
    expect(statikKaynaklar(siralama).filter((k) => k === '@/services/firestore-plan' || k.startsWith('firebase/'))).toEqual([])
    expect(siralama).toMatch(dinamikAuth('@/services/firestore-plan'))

    // Profile: auth/hesapSilme/firestore-plan/HesapSilmeKarti statik yok; HesapSilmeKarti lazy + Suspense
    const profile = oku('src/pages/Profile.tsx')
    const profileYasak = (k: string) =>
      k === '@/services/auth' || k === '@/services/hesapSilme' || k === '@/services/firestore-plan' ||
      k === '../components/HesapSilmeKarti' || k.startsWith('firebase/')
    expect(statikKaynaklar(profile).filter(profileYasak)).toEqual([])
    expect(profile).toContain('lazy(')
    expect(profile).toContain('<Suspense')
    expect(profile).toMatch(dinamikAuth('../components/HesapSilmeKarti'))
    expect(profile).toMatch(dinamikAuth('@/services/hesapSilme'))
    expect(statikKaynaklar(profile)).toContain('../lib/authProvider')

    // LGS / TusDus: prefs yalnız dinamik; LGS lgsTercihKey saf lib'den
    for (const yol of ['src/pages/LGS.tsx', 'src/pages/TusDus.tsx']) {
      const src = oku(yol)
      expect(statikKaynaklar(src).filter((k) => k === '@/services/firestore-prefs' || k.startsWith('firebase/')), yol).toEqual([])
      expect(src, yol).toMatch(dinamikAuth('@/services/firestore-prefs'))
    }
    expect(statikKaynaklar(oku('src/pages/LGS.tsx'))).toContain('../lib/lgsTercihKey')

    // Deneme / Notlar / Pano: firestore-plan yalnız dinamik import()
    for (const yol of ['src/pages/Deneme.tsx', 'src/pages/Notlar.tsx', 'src/pages/Pano.tsx']) {
      const src = oku(yol)
      expect(statikKaynaklar(src).filter((k) => k === '@/services/firestore-plan' || k.startsWith('firebase/')), yol).toEqual([])
      expect(src, yol).toMatch(dinamikAuth('@/services/firestore-plan'))
    }

    // Saf yardımcılar: firebase/firestore importu yok
    for (const yol of ['src/lib/lgsTercihKey.ts', 'src/lib/authProvider.ts']) {
      const kaynaklar = statikKaynaklar(oku(yol))
      expect(kaynaklar.filter((k) => k.startsWith('firebase/') || k.includes('firestore')), yol).toEqual([])
    }
  })
})
