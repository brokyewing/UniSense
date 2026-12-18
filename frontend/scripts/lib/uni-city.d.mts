export function trLower(s: unknown): string
export function foldTr(s: unknown): string
export function slugify(name: unknown): string
export function safeHttpUrl(url: unknown): string
export function siralaUniversiteler<T extends Record<string, any>>(unis: T[]): T[]
export function siralaProgramlar<T extends { r?: { base_score?: number | null } | null }>(progs: T[]): T[]
export function programKaydi(
  d: Record<string, any>,
  r: Record<string, any> | undefined,
  u: Record<string, any> | undefined,
  guideSlugs: Set<string>,
): Record<string, any>
export function ilVerisiKur(p: {
  slug: string
  city: string
  unis: Record<string, any>[]
  depts: Record<string, any>[]
  rankByCode: Map<string, Record<string, any>>
  uniLookup: Map<string, Record<string, any>>
  guideSlugs: Set<string>
  dataYili: number | null
}): Record<string, any>
