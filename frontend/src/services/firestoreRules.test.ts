import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const repoRoot = resolve(process.cwd(), '..')
const rules = readFileSync(resolve(repoRoot, 'firestore.rules'), 'utf8')
const indexesRaw = readFileSync(resolve(repoRoot, 'firestore.indexes.json'), 'utf8')

describe('firestore.rules & firestore.indexes.json sözleşme testleri', () => {
  it('rules_version = 2, dengeli süslü parantezler ve en altta catch-all deny içerir', () => {
    expect(rules).toContain("rules_version = '2';")
    const openCount = (rules.match(/\{/g) || []).length
    const closeCount = (rules.match(/\}/g) || []).length
    expect(openCount).toBe(closeCount)
    expect(openCount).toBeGreaterThan(20)
    expect(rules).toMatch(/match \/\{document=\*\*\}[\s\S]*allow read, write: if false;/)
  })

  it('ön yüzün kullandığı tüm koleksiyonlarda sahiplik ve boyut sınırı vardır', () => {
    const expectedBlocks = [
      'match /users/{uid}',
      'match /tercih/{code}',
      'match /dgs_tercih/{programKodu}',
      'match /kpss_tercih/{kadroKodu}',
      'match /tus_tercih/{programKodu}',
      'match /dus_tercih/{programKodu}',
      'match /lgs_tercih/{liseKey}',
      'match /konu_ilerleme/{sinav}',
      'match /aktivite/{doc}',
      'match /pushTokens/{token}',
      'match /yanlislar/{id}',
      'match /notlar/{id}',
      'match /kartlar/{id}',
      'match /istatistik/{doc}',
      'match /denemeler/{id}',
      'match /soru_kayit/{id}',
      'match /plan_config/{doc}',
      'match /plan_gorev/{id}',
      'match /queries/{qid}',
      'match /sessions/{sid}',
      'match /messages/{mid}',
      'match /siralama/{uid}',
    ]
    for (const block of expectedBlocks) {
      expect(rules).toContain(block)
    }
    expect(rules).toContain('function isOwner(uid)')
    expect(rules).toContain('function fieldCountMax(n)')
  })

  it('kritik güvenlik değişmezlerini (email_verified, genel tekil doc, siralama taklit engeli) korur', () => {
    expect(rules).toContain('request.auth.token.email_verified == true')
    expect(rules).toContain("doc == 'genel'")
    expect(rules).toContain('(admin|unisense|moderator|official)')
    expect(rules).toContain("[\\\\r\\\\n]")
  })

  it('firestore.indexes.json geçerli JSON ve denemeler + soru_kayit indexlerini içerir', () => {
    const parsed = JSON.parse(indexesRaw)
    expect(Array.isArray(parsed.indexes)).toBe(true)
    const groups = new Set(parsed.indexes.map((ix: any) => ix.collectionGroup))
    expect(groups.has('denemeler')).toBe(true)
    expect(groups.has('soru_kayit')).toBe(true)
  })
})
