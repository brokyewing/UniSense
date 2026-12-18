import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  onSnapshot: vi.fn(),
  unsubs: [vi.fn(), vi.fn()],
}))

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(),
  doc: vi.fn(),
  setDoc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  updateDoc: vi.fn(),
  collection: vi.fn(),
  addDoc: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  onSnapshot: h.onSnapshot,
  deleteDoc: vi.fn(),
  serverTimestamp: vi.fn(),
  writeBatch: vi.fn(),
  increment: vi.fn(),
  deleteField: vi.fn(),
  getCountFromServer: vi.fn(),
}))
vi.mock('./firebase-init', () => ({ app: {}, db: {} }))

import { onSnapshot, freezeAndDetachListeners, thawListeners, isWriteBlocked, markUidDeleted } from './firestore-core'

beforeEach(() => {
  h.onSnapshot.mockReset()
  h.unsubs.forEach((u) => u.mockReset())
})

describe('firestore-core — dinleyici dondurma', () => {
  it('freeze açık dinleyicileri gerçekten durdurur ve yenilerini engeller', () => {
    h.onSnapshot
      .mockImplementationOnce(() => h.unsubs[0])
      .mockImplementationOnce(() => h.unsubs[1])

    const ilk = onSnapshot({} as any, () => {})
    const ikinci = onSnapshot({} as any, () => {})
    expect(h.onSnapshot).toHaveBeenCalledTimes(2)
    expect(ilk).not.toBe(h.unsubs[0]) // sarmalanmış unsub (küme temizliği için)

    freezeAndDetachListeners()

    expect(h.unsubs[0]).toHaveBeenCalledTimes(1)
    expect(h.unsubs[1]).toHaveBeenCalledTimes(1)
    expect(isWriteBlocked('u1')).toBe(true)

    // Donduruluyken yeni dinleyici açılmaz; döndürülen no-op güvenlidir.
    const donmus = onSnapshot({} as any, () => {})
    expect(donmus).toBeInstanceOf(Function)
    donmus()
    expect(h.onSnapshot).toHaveBeenCalledTimes(2)

    thawListeners()
    expect(isWriteBlocked('u1')).toBe(false)
    onSnapshot({} as any, () => {})
    expect(h.onSnapshot).toHaveBeenCalledTimes(3)
  })

  it('silinen uid arka plan yazılarını sürekli bloklar', () => {
    expect(isWriteBlocked('u1')).toBe(false)
    markUidDeleted('u1')
    expect(isWriteBlocked('u1')).toBe(true)
    expect(isWriteBlocked('baska')).toBe(false)
  })
})
