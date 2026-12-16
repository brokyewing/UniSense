export type SatirTipi = 'bos' | 'hr' | 'madde' | 'baslik' | 'p'
export type SatirParcasi = { t: 'text' | 'b' | 'em'; v: string }
export function satirTipi(raw: unknown): { tip: SatirTipi; metin: string }
export function satirParcalari(text: unknown): SatirParcasi[]
export function rehberOzet(content: unknown): string
export function rehberHtml(content: unknown, esc: (s: string) => string): string
