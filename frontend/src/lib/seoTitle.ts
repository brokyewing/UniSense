/**
 * Sayfa `<title>` / meta açıklama üretimi — TEK KAYNAK: scripts/lib/seo-text.mjs.
 * Prerender (Node) ve istemci aynı kodu çalıştırır; burada kopya mantık tutulmaz.
 */
import { TR_ILLER } from './iller'
import { slugifyTr } from './trFormat'

export {
  SEO_TITLE_MAX,
  SEO_DESC_MAX,
  cutAtWord,
  fitTitle,
  clampDesc,
  miEki,
  bolumTitle,
  ozetTitle,
  vsTitle,
  cityUniTitle,
  lgsCityTitle,
} from '../../scripts/lib/seo-text.mjs'

/**
 * Veri gelmeden geçici il adı: slug'da Türkçe harf yok ("adiyaman"), bu yüzden TR_ILLER'den
 * eşleşen gerçek ad ("ADIYAMAN" → trTitleCase ile "Adıyaman") döndürülür. Eşleşme yoksa slug'ın kendisi.
 */
export function ilAdiFromSlug(slug: string): string {
  return TR_ILLER.find((il) => slugifyTr(il) === slug) ?? slug
}
