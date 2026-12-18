import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  blocked: false,
  setDoc: vi.fn(),
  isWriteBlocked: vi.fn(() => h.blocked),
}))

vi.mock('./firestore-core', () => ({
  db: {},
  watchSubcollection: vi.fn(),
  getSubcollectionDoc: vi.fn(),
  addSubcollectionDoc: vi.fn(),
  updateSubcollectionDoc: vi.fn(),
  deleteSubcollectionDoc: vi.fn(),
  setSubcollectionDoc: h.setDoc,
  increment: (n: number) => n,
  serverTimestamp: () => 'now',
  isWriteBlocked: h.isWriteBlocked,
}))

import { kullanimEkle } from './firestore-study'

beforeEach(() => {
  h.blocked = false
  h.setDoc.mockReset()
  h.isWriteBlocked.mockImplementation(() => h.blocked)
})

describe('kullanimEkle — silme sırasında yazma', () => {
  it('dondurma bayrağı açıkken Firestore yazısı yapmaz', async () => {
    h.blocked = true

    await kullanimEkle('u1', 5)

    expect(h.isWriteBlocked).toHaveBeenCalledWith('u1')
    expect(h.setDoc).not.toHaveBeenCalled()
  })

  it('normalde istatistik belgesine yazmaya devam eder', async () => {
    await kullanimEkle('u1', 3)

    expect(h.setDoc).toHaveBeenCalledTimes(1)
    expect(h.setDoc.mock.calls[0][0]).toBe('u1')
    expect(h.setDoc.mock.calls[0][1]).toBe('istatistik')
    expect(h.setDoc.mock.calls[0][2]).toBe('genel')
    expect(h.setDoc.mock.calls[0][4]).toBe(true)
  })
})
