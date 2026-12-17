export function jsonGuvenli(obj: unknown): string
export function jsonGom(id: string, obj: unknown): string
export function jsonOku<T = any>(id: string, doc?: Pick<Document, 'getElementById'> | null): T | null
