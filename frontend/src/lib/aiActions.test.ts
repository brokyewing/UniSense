// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'

const store = new Map<string, string>()
const memoryStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => { store.set(k, String(v)) },
  removeItem: (k: string) => { store.delete(k) },
  clear: () => { store.clear() },
}
vi.stubGlobal('localStorage', memoryStorage)

vi.mock('@/services/api', () => ({
  api: {
    konular: vi.fn(async () => ({
      dersler: {
        Matematik: ['Temel Kavramlar', 'Türev'],
      },
    })),
    programsLookup: vi.fn(async () => ({ programs: [] })),
    preferencesResolve: vi.fn(async () => ({ sinav: 'YKS', items: [] })),
  },
}))

vi.mock('@/services/firestore-plan', () => ({
  recordActivity: vi.fn(async () => 1),
  getPlanConfig: vi.fn(async () => null),
  setPlanConfig: vi.fn(async () => {}),
  addPlanGorev: vi.fn(async () => 'id1'),
  addPlanGorevler: vi.fn(async () => {}),
  removePlanGorev: vi.fn(async () => {}),
  watchPlanGorevler: vi.fn(() => () => {}),
  getKonuChecked: vi.fn(async () => ({})),
  getSoruList: vi.fn(async () => []),
}))

const mockPrefRows = vi.hoisted(() => ({ current: [] as any[] }))
const mockNoteRows = vi.hoisted(() => ({ current: [] as any[] }))
const mockPrefsFns = vi.hoisted(() => ({
  removeFromTercih: vi.fn(async () => {}),
  removeFromKpssTercih: vi.fn(async () => {}),
  removeFromDgsTercih: vi.fn(async () => {}),
  removeFromLgsTercih: vi.fn(async () => {}),
  removeFromUzmanlikTercih: vi.fn(async () => {}),
  reorderTercihList: vi.fn(async () => {}),
  reorderKpssTercih: vi.fn(async () => {}),
  reorderDgsTercih: vi.fn(async () => {}),
  reorderLgsTercih: vi.fn(async () => {}),
  reorderUzmanlikTercih: vi.fn(async () => {}),
}))
const mockStudyFns = vi.hoisted(() => ({
  updateNot: vi.fn(async () => {}),
  removeNot: vi.fn(async () => {}),
}))

vi.mock('@/services/firestore-prefs', () => ({
  watchTercihList: vi.fn((_uid: string, cb: (r: any[]) => void) => { cb(mockPrefRows.current); return () => {} }),
  watchKpssTercih: vi.fn((_uid: string, cb: (r: any[]) => void) => { cb(mockPrefRows.current); return () => {} }),
  watchDgsTercih: vi.fn((_uid: string, cb: (r: any[]) => void) => { cb(mockPrefRows.current); return () => {} }),
  watchLgsTercih: vi.fn((_uid: string, cb: (r: any[]) => void) => { cb(mockPrefRows.current); return () => {} }),
  watchUzmanlikTercih: vi.fn((_uid: string, _s: string, cb: (r: any[]) => void) => { cb(mockPrefRows.current); return () => {} }),
  addToTercih: vi.fn(async () => {}),
  addToKpssTercih: vi.fn(async () => {}),
  addToDgsTercih: vi.fn(async () => {}),
  addToLgsTercih: vi.fn(async () => {}),
  addToUzmanlikTercih: vi.fn(async () => {}),
  ...mockPrefsFns,
}))

vi.mock('@/services/firestore-study', () => ({
  watchNotlar: vi.fn((_uid: string, cb: (r: any[]) => void) => { cb(mockNoteRows.current); return () => {} }),
  addNot: vi.fn(async () => 'n-new'),
  getKonuIlerleme: vi.fn(async () => ({})),
  setKonuIlerleme: vi.fn(async () => {}),
  addSoruKayit: vi.fn(async () => 's-new'),
  addDeneme: vi.fn(async () => 'd-new'),
  ...mockStudyFns,
}))

import { executeCoachActions, getTodayQuestionCount } from './aiActions'
import { isoGun, isoHafta } from './planlayici'

describe('aiActions (misafir modu)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('set_daily_goal writes gunlukSoruHedef into guest config', async () => {
    const res = await executeCoachActions(
      [
        {
          type: 'set_daily_goal',
          label: 'YKS günlük 40 soru',
          auto_apply: true,
          payload: { sinav: 'YKS', gunluk_soru: 40, hedef_saat: 20 },
        },
      ],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(res[0].ok).toBe(true)
    const cfg = JSON.parse(localStorage.getItem('unisense_plan_cfg') || '{}')
    expect(cfg.gunlukSoruHedef).toBe(40)
    expect(cfg.hedefSaat).toBe(20)
    expect(cfg.track).toBe('YKS')
  })

  it('log_questions records daily questions and updates getTodayQuestionCount', async () => {
    const res = await executeCoachActions(
      [
        {
          type: 'log_questions',
          label: '40 soru kaydedildi',
          auto_apply: true,
          payload: { sinav: 'YKS', ders: 'Türkçe', konu: 'Paragraf', cozulen: 40, dogru: 35 },
        },
      ],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(res[0].ok).toBe(true)
    const list = JSON.parse(localStorage.getItem('unisense_soru_YKS') || '[]')
    expect(list).toHaveLength(1)
    expect(getTodayQuestionCount(list, isoGun())).toBe(40)
  })

  it('add_task and mark_topic_done persist guest tasks and checked topic map', async () => {
    const res = await executeCoachActions(
      [
        {
          type: 'add_task',
          label: 'Görev eklendi',
          auto_apply: true,
          payload: { sinav: 'YKS', title: 'Türev tekrarı', ders: 'Matematik', konu: 'Türev', gun_offset: 0 },
        },
        {
          type: 'mark_topic_done',
          label: 'Konu işaretlendi',
          auto_apply: true,
          payload: { sinav: 'YKS', konu: 'Türev' },
        },
      ],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(res.every((r) => r.ok)).toBe(true)

    const hafta = isoHafta(new Date())
    const tasks = JSON.parse(localStorage.getItem(`unisense_plan_${hafta}`) || '[]')
    expect(tasks.some((t: any) => t.title === 'Türev tekrarı' && t.source === 'ai')).toBe(true)

    const checked = JSON.parse(localStorage.getItem('unisense_konu_v1_YKS') || '{}')
    expect(checked['|Matematik|Türev']).toBe(true)
  })

  it('add_deneme persists KPSS trial without type field and exact net/puan', async () => {
    const res = await executeCoachActions(
      [
        {
          type: 'add_deneme',
          label: 'KPSS · Pozitif Bilgi Sınavı',
          auto_apply: true,
          payload: {
            sinav: 'KPSS',
            ad: 'Pozitif Bilgi Sınavı',
            gun_offset: 0,
            girdi: {
              kpss_gy: { d: 50, y: 5 },
              kpss_gk: { d: 40, y: 10 },
            },
          },
        },
      ],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(res[0].ok).toBe(true)
    const list = JSON.parse(localStorage.getItem('unisense_deneme_KPSS') || '[]')
    expect(list).toHaveLength(1)
    expect(list[0].ad).toBe('Pozitif Bilgi Sınavı')
    expect(list[0].toplamNet).toBe(86.25)
    expect(list[0].puan).toBe(83.13)
    expect('type' in list[0]).toBe(false)
  })

  it('add_note, log_study_time and complete_task update guest stores', async () => {
    const hafta = isoHafta(new Date())
    const res = await executeCoachActions(
      [
        {
          type: 'add_task',
          label: 'Görev',
          auto_apply: true,
          payload: { sinav: 'YKS', title: 'Paragraf tekrarı', gun_offset: 0 },
        },
        {
          type: 'complete_task',
          label: 'Tamamlandı',
          auto_apply: true,
          payload: { sinav: 'YKS', title: 'Paragraf tekrarı' },
        },
        {
          type: 'add_note',
          label: 'Not',
          auto_apply: true,
          payload: { sinav: 'KPSS', ders: 'Türkçe', metin: 'Önce soru kökünü oku' },
        },
        {
          type: 'log_study_time',
          label: 'Süre',
          auto_apply: true,
          payload: { sinav: 'YKS', ders: 'Matematik', dakika: 90 },
        },
      ],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(res.every((r) => r.ok)).toBe(true)

    const tasks = JSON.parse(localStorage.getItem(`unisense_plan_${hafta}`) || '[]')
    expect(tasks.some((t: any) => t.title === 'Paragraf tekrarı' && t.status === 'done')).toBe(true)

    const notlar = JSON.parse(localStorage.getItem('unisense_notlar') || '[]')
    expect(notlar[0].metin).toBe('[Türkçe] Önce soru kökünü oku')

    const sure = JSON.parse(localStorage.getItem('unisense_sure') || '{}')
    expect(sure.sureDk).toBe(90)
    expect(sure.dersSure.Matematik).toBe(90)
  })

  it('update_profile syncs Profile.tsx schema fields and executes all Paket C mutations', async () => {
    const hafta = isoHafta(new Date())
    localStorage.setItem('unisense_guest_tercih_yks', JSON.stringify([
      { department_code: '203910363', department_name: 'Bilgisayar Müh', university_name: 'Boğaziçi', last_year_base_rank: 5000, order: 1 },
      { department_code: '105510079', department_name: 'Yazılım Müh', university_name: 'İTÜ', last_year_base_rank: 1500, order: 2 },
    ]))

    const res = await executeCoachActions(
      [
        {
          type: 'update_profile',
          label: 'Profil güncellendi',
          auto_apply: true,
          payload: { sinav: 'YKS', siralama: 25000, puan: 445, puan_turu: 'SAY', obp: 460, sehirler: ['İSTANBUL', 'ANKARA'] },
        },
        {
          type: 'mark_topic_done',
          label: 'İşaretlendi',
          auto_apply: true,
          payload: { sinav: 'YKS', konu: 'Türev' },
        },
        {
          type: 'unmark_topic_done',
          label: 'İşaret kaldırıldı',
          auto_apply: true,
          payload: { sinav: 'YKS', konu: 'Türev' },
        },
        {
          type: 'add_task',
          label: 'Görev eklendi',
          auto_apply: true,
          payload: { sinav: 'YKS', title: 'Optik tekrarı', gun_offset: 0 },
        },
        {
          type: 'reschedule_task',
          label: 'Taşındı',
          auto_apply: true,
          payload: { sinav: 'YKS', title: 'Optik tekrarı', gun_offset: 1 },
        },
        {
          type: 'delete_task',
          label: 'Silindi',
          auto_apply: true,
          payload: { sinav: 'YKS', title: 'Optik tekrarı' },
        },
        {
          type: 'add_note',
          label: 'Not eklendi',
          auto_apply: true,
          payload: { sinav: 'YKS', ders: 'Türkçe', metin: 'Paragraf taktiği' },
        },
        {
          type: 'complete_note',
          label: 'Not tamamlandı',
          auto_apply: true,
          payload: { metin: 'Paragraf taktiği' },
        },
        {
          type: 'delete_note',
          label: 'Not silindi',
          auto_apply: true,
          payload: { metin: 'Paragraf taktiği' },
        },
        {
          type: 'reorder_preferences',
          label: 'Sıralandı',
          auto_apply: true,
          payload: { sinav: 'YKS', strategy: 'optimal' },
        },
        {
          type: 'remove_preference',
          label: 'Çıkarıldı',
          auto_apply: true,
          payload: { sinav: 'YKS', code: '203910363', query: 'Boğaziçi' },
        },
        {
          type: 'open_compare',
          label: 'Karşılaştır',
          auto_apply: true,
          payload: { codes: ['203910363', '105510079'] },
        },
      ],
      { user: null, defaultTrack: 'YKS' }
    )

    expect(res.every((r) => r.ok)).toBe(true)
    const gp = JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}')
    expect(gp.rank).toBe(25000)
    expect(gp.score).toBe(445)
    expect(gp.scoreType).toBe('SAY')
    expect(gp.obp).toBe(460)
    expect(gp.preferredCities).toEqual(['İSTANBUL', 'ANKARA'])

    const checked = JSON.parse(localStorage.getItem('unisense_konu_v1_YKS') || '{}')
    expect(Object.keys(checked)).toHaveLength(0)

    const notlar = JSON.parse(localStorage.getItem('unisense_notlar') || '[]')
    expect(notlar).toHaveLength(0)

    const tasks = JSON.parse(localStorage.getItem(`unisense_plan_${hafta}`) || '[]')
    expect(tasks.some((t: any) => t.title === 'Optik tekrarı')).toBe(false)

    const tercih = JSON.parse(localStorage.getItem('unisense_guest_tercih_yks') || '[]')
    expect(tercih).toHaveLength(1)
    expect(tercih[0].department_code).toBe('105510079')

    const cmp = res.find((r) => r.type === 'open_compare')
    expect(cmp?.navigateTo).toBe('/karsilastir?d=203910363,105510079')
  })
})

describe('aiActions (girişli kullanıcı Firestore dalları)', () => {
  beforeEach(() => {
    localStorage.clear()
    mockPrefRows.current = []
    mockNoteRows.current = []
    vi.clearAllMocks()
  })

  it('remove_preference resolves docId across KPSS, LGS and TUS schemas', async () => {
    const authUser = { uid: 'u-1' }

    mockPrefRows.current = [{ id: 'doc-kpss-1', kadro_kodu: '20261234', unvan: 'Mühendis', kurum: 'DSİ' }]
    const rKpss = await executeCoachActions(
      [{ type: 'remove_preference', label: 'KPSS sil', auto_apply: true, payload: { sinav: 'KPSS', code: '20261234' } }],
      { user: authUser, defaultTrack: 'KPSS' },
    )
    expect(rKpss[0].ok).toBe(true)
    expect(mockPrefsFns.removeFromKpssTercih).toHaveBeenCalledWith('u-1', 'doc-kpss-1')

    mockPrefRows.current = [{ id: 'ankara-fen-lisesi-cankaya-ingilizce-0.12', okul: 'Ankara Fen Lisesi', il: 'Ankara' }]
    const rLgs = await executeCoachActions(
      [{ type: 'remove_preference', label: 'LGS sil', auto_apply: true, payload: { sinav: 'LGS', code: 'ankara-fen-lisesi-cankaya-ingilizce-0.12' } }],
      { user: authUser, defaultTrack: 'LGS' },
    )
    expect(rLgs[0].ok).toBe(true)
    expect(mockPrefsFns.removeFromLgsTercih).toHaveBeenCalledWith('u-1', 'ankara-fen-lisesi-cankaya-ingilizce-0.12')

    mockPrefRows.current = [{ id: 'doc-tus-9', kod: '8801', dal: 'Kardiyoloji', kurum: 'Hacettepe' }]
    const rTus = await executeCoachActions(
      [{ type: 'remove_preference', label: 'TUS sil', auto_apply: true, payload: { sinav: 'TUS', code: '8801' } }],
      { user: authUser, defaultTrack: 'TUS' },
    )
    expect(rTus[0].ok).toBe(true)
    expect(mockPrefsFns.removeFromUzmanlikTercih).toHaveBeenCalledWith('u-1', 'TUS', 'doc-tus-9')
  })

  it('reorder_preferences and complete_note/delete_note call Firestore mutations for authed user', async () => {
    const authUser = { uid: 'u-1' }

    mockPrefRows.current = [
      { id: '2039', department_code: '2039', last_year_base_rank: 50000 },
      { id: '1055', department_code: '1055', last_year_base_rank: 12000 },
    ]
    mockNoteRows.current = [
      { id: 'n-1', metin: 'Türev tekrar notu', tamamlandi: false },
    ]

    const res = await executeCoachActions(
      [
        { type: 'reorder_preferences', label: 'Sırala', auto_apply: true, payload: { sinav: 'YKS', strategy: 'optimal' } },
        { type: 'complete_note', label: 'Tamamla', auto_apply: true, payload: { metin: 'Türev tekrar' } },
        { type: 'delete_note', label: 'Sil', auto_apply: true, payload: { metin: 'Türev tekrar' } },
      ],
      { user: authUser, defaultTrack: 'YKS' },
    )

    expect(res.every((r) => r.ok)).toBe(true)
    expect(mockPrefsFns.reorderTercihList).toHaveBeenCalledTimes(1)
    const sortedArg = ((mockPrefsFns.reorderTercihList.mock.calls[0] as any[]) || [])[1] as any[]
    expect(sortedArg.map((x: any) => x.department_code)).toEqual(['1055', '2039'])
    expect(mockStudyFns.updateNot).toHaveBeenCalledWith('u-1', 'n-1', { tamamlandi: true })
    expect(mockStudyFns.removeNot).toHaveBeenCalledWith('u-1', 'n-1')
  })
})

describe('aiActions: Türkçe harf dönüşümü (IE-031)', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  const denemeTuru = async (sinav: string, type: string) => {
    localStorage.clear()
    const res = await executeCoachActions(
      [{ type: 'add_deneme', label: 'x', auto_apply: true, payload: { sinav, type, girdi: {} } }],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(res[0].ok).toBe(true)
    return JSON.parse(localStorage.getItem(`unisense_deneme_${sinav}`) || '[]')[0].type
  }

  it('YKS deneme: dil/DIL/Dil/DİL → DİL, soz/söz/SOZ → SÖZ', async () => {
    for (const t of ['dil', 'DIL', 'Dil', 'DİL']) expect(await denemeTuru('YKS', t)).toBe('DİL')
    for (const t of ['soz', 'söz', 'SOZ', 'SÖZ']) expect(await denemeTuru('YKS', t)).toBe('SÖZ')
  })

  it('YKS deneme: SAY/EA/TYT korunur, geçersiz tür TYT\'ye düşer', async () => {
    expect(await denemeTuru('YKS', 'say')).toBe('SAY')
    expect(await denemeTuru('YKS', 'ea')).toBe('EA')
    expect(await denemeTuru('YKS', 'tyt')).toBe('TYT')
    expect(await denemeTuru('YKS', 'xyz')).toBe('TYT')
  })

  it('DGS deneme: SÖZ kabul, DİL kabul EDİLMEZ (DGS\'de dil yok) → SAY', async () => {
    expect(await denemeTuru('DGS', 'soz')).toBe('SÖZ')
    expect(await denemeTuru('DGS', 'SÖZ')).toBe('SÖZ')
    expect(await denemeTuru('DGS', 'ea')).toBe('EA')
    expect(await denemeTuru('DGS', 'dil')).toBe('SAY')
    expect(await denemeTuru('DGS', 'DİL')).toBe('SAY')
  })

  it('update_profile: puan_turu "dil" → scoreType DİL; DGS "soz" → dgs.type SÖZ (H3)', async () => {
    await executeCoachActions(
      [{ type: 'update_profile', label: 'p', auto_apply: true, payload: { sinav: 'YKS', puan_turu: 'dil' } }],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}').scoreType).toBe('DİL')
    await executeCoachActions(
      [{ type: 'update_profile', label: 'p', auto_apply: true, payload: { sinav: 'YKS', puan_turu: 'söz' } }],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}').scoreType).toBe('SÖZ')
    await executeCoachActions(
      [{ type: 'update_profile', label: 'p', auto_apply: true, payload: { sinav: 'DGS', puan_turu: 'soz' } }],
      { user: null, defaultTrack: 'DGS' }
    )
    expect(JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}').dgs?.type).toBe('SÖZ')
  })

  it('update_profile: şehirler Türkçe büyütülür (izmir → İZMİR, istanbul → İSTANBUL) (H4)', async () => {
    await executeCoachActions(
      [{ type: 'update_profile', label: 'p', auto_apply: true, payload: { sinav: 'YKS', sehirler: ['izmir', ' istanbul ', 'Ankara'] } }],
      { user: null, defaultTrack: 'YKS' }
    )
    expect(JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}').preferredCities)
      .toEqual(['İZMİR', 'İSTANBUL', 'ANKARA'])
  })

  it('update_profile DGS: yalnız SAY/EA/SÖZ yazılır, geçersiz değer (dil, xyz) reddedilir (IE-032)', async () => {
    const dgsTipi = async (puan_turu: string) => {
      localStorage.clear()
      await executeCoachActions(
        [{ type: 'update_profile', label: 'p', auto_apply: true, payload: { sinav: 'DGS', puan_turu } }],
        { user: null, defaultTrack: 'DGS' }
      )
      return JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}').dgs?.type
    }
    expect(await dgsTipi('say')).toBe('SAY')
    expect(await dgsTipi('ea')).toBe('EA')
    expect(await dgsTipi('soz')).toBe('SÖZ')
    expect(await dgsTipi('dil')).toBeUndefined()
    expect(await dgsTipi('DİL')).toBeUndefined()
    expect(await dgsTipi('xyz')).toBeUndefined()
  })

  describe('update_profile: puan türü tek yerde normalleştirilir (IE-032 Tur 2)', () => {
    const guncelle = async (payload: Record<string, any>, onceki?: Record<string, any>) => {
      localStorage.clear()
      if (onceki) localStorage.setItem('unisense_guest_profile', JSON.stringify(onceki))
      const res = await executeCoachActions(
        [{ type: 'update_profile', label: 'p', auto_apply: true, payload }],
        { user: null, defaultTrack: payload.sinav }
      )
      return { res: res[0], gp: JSON.parse(localStorage.getItem('unisense_guest_profile') || '{}') }
    }

    it('DGS puan\'lı yol: dil/Sayısal/ea/soz normalleştirilir ve izinli listeden geçer', async () => {
      expect((await guncelle({ sinav: 'DGS', puan: 280, puan_turu: 'Sayısal' })).gp.dgs).toMatchObject({ score: 280, type: 'SAY' })
      expect((await guncelle({ sinav: 'DGS', puan: 280, puan_turu: 'ea' })).gp.dgs).toMatchObject({ type: 'EA' })
      expect((await guncelle({ sinav: 'DGS', puan: 280, puan_turu: 'soz' })).gp.dgs).toMatchObject({ type: 'SÖZ' })
    })

    it('DGS geçersiz tür (dil): puan güncellenir, tür değişmez/yazılmaz, mesaj söyler', async () => {
      const a = await guncelle({ sinav: 'DGS', puan: 280, puan_turu: 'dil' })
      expect(a.res.ok).toBe(true)
      expect(a.gp.dgs.score).toBe(280)
      expect('type' in a.gp.dgs).toBe(false)
      expect(a.res.detail).toContain('puan türü geçersiz (SAY/EA/SÖZ), değişmedi')
      const b = await guncelle({ sinav: 'DGS', puan: 290, puan_turu: 'dil' }, { dgs: { score: 100, type: 'EA' } })
      expect(b.gp.dgs).toMatchObject({ score: 290, type: 'EA' })
    })

    it('DGS puan\'sız ve puan\'lı yol aynı sonucu verir; puan_turu yoksa eski varsayılan SAY', async () => {
      for (const girdi of ['dil', 'xyz', 'say', 'söz']) {
        const p1 = (await guncelle({ sinav: 'DGS', puan: 280, puan_turu: girdi })).gp.dgs?.type
        const p2 = (await guncelle({ sinav: 'DGS', puan_turu: girdi })).gp.dgs?.type
        expect(p1).toBe(p2)
      }
      expect((await guncelle({ sinav: 'DGS', puan: 280 })).gp.dgs.type).toBe('SAY')
    })

    it('YKS: geçerli türler normalleştirilir; xyz reddedilir (scoreType değişmez), mesaj söyler', async () => {
      expect((await guncelle({ sinav: 'YKS', puan_turu: 'dil' })).gp.scoreType).toBe('DİL')
      expect((await guncelle({ sinav: 'YKS', puan: 400, puan_turu: 'sayısal' })).gp.scoreType).toBe('SAY')
      expect((await guncelle({ sinav: 'YKS', puan_turu: 'tyt' })).gp.scoreType).toBe('TYT')
      const x = await guncelle({ sinav: 'YKS', puan: 400, puan_turu: 'xyz' }, { scoreType: 'EA' })
      expect(x.gp.scoreType).toBe('EA')
      expect(x.gp.score).toBe(400)
      expect(x.res.detail).toContain('puan türü geçersiz (SAY/EA/SÖZ/DİL/TYT), değişmedi')
      expect(x.res.detail).toContain('Puan 400 güncellendi')
      expect(x.res.detail).not.toContain('değişmedi güncellendi')
      const y = await guncelle({ sinav: 'YKS', puan_turu: 'xyz' })
      expect(y.gp.scoreType).toBeUndefined()
      expect(y.res.detail).toContain('puan türü geçersiz (SAY/EA/SÖZ/DİL/TYT), değişmedi')
      expect(y.res.detail).not.toContain('güncellendi')
    })

    it('şehirler: Izmir → İZMİR, isparta → ISPARTA (tr büyütme İSPARTA vermez), bilinmeyen İ korunur', async () => {
      const { gp } = await guncelle({ sinav: 'YKS', sehirler: ['Izmir', 'isparta', ' iskenderun ', 'KIRKLARELI'] })
      expect(gp.preferredCities).toEqual(['İZMİR', 'ISPARTA', 'İSKENDERUN', 'KIRKLARELİ'])
    })
  })
})