import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { normPuanTuru } from './trFormat'
import { satirTipi, satirParcalari, rehberOzet, rehberHtml } from '../../scripts/lib/rehber.mjs'

const apiFetch = vi.fn()
vi.mock('./api', () => ({ apiFetch: (...a: unknown[]) => apiFetch(...a) }))
vi.mock('../components/three/LazyBackgroundScene', () => ({ default: () => null }))

import BolumDetay from '../pages/BolumDetay'

// prerender.mjs'teki esc ile aynı
const esc = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

describe('normPuanTuru', () => {
  it('dil yazımları → DİL', () => {
    for (const t of ['dil', 'DIL', 'Dil', 'DİL', 'dİl']) expect(normPuanTuru(t)).toBe('DİL')
  })
  it('söz yazımları → SÖZ', () => {
    for (const t of ['soz', 'söz', 'SOZ', 'SÖZ', 'Söz']) expect(normPuanTuru(t)).toBe('SÖZ')
  })
  it('diğerleri Türkçe büyütülür; boş/null güvenli', () => {
    expect(normPuanTuru('say')).toBe('SAY')
    expect(normPuanTuru('ea')).toBe('EA')
    expect(normPuanTuru('tyt')).toBe('TYT')
    expect(normPuanTuru('izmir')).toBe('İZMİR')
    expect(normPuanTuru('')).toBe('')
    expect(normPuanTuru(null)).toBe('')
    expect(normPuanTuru(undefined)).toBe('')
  })
})

describe('rehber: satır sınıflaması', () => {
  it('--- / *** (en az 3) yatay çizgi; 2 karakter ve karışık değil', () => {
    expect(satirTipi('---').tip).toBe('hr')
    expect(satirTipi('  -----  ').tip).toBe('hr')
    expect(satirTipi('***').tip).toBe('hr')
    expect(satirTipi('--').tip).not.toBe('hr')
    expect(satirTipi('-*-').tip).not.toBe('hr')
    expect(satirTipi('---x').tip).not.toBe('hr')
  })
  it('madde, başlık, paragraf', () => {
    expect(satirTipi('* Veri Yapıları')).toEqual({ tip: 'madde', metin: 'Veri Yapıları' })
    expect(satirTipi('- Veri')).toEqual({ tip: 'madde', metin: 'Veri' })
    expect(satirTipi('**🎓 Bölüm Nedir:**').tip).toBe('baslik')
    expect(satirTipi('* **Kalın:** metin').tip).toBe('madde')
    // React'in eski çapalı kuralı: ilk 3 karakterden sonra gelen ** başlık değil, paragraf
    expect(satirTipi("Türkiye'de **Mühendis** olmak").tip).toBe('p')
    expect(satirTipi('').tip).toBe('bos')
  })
})

describe('rehber: diyez başlıklar', () => {
  it('#…###### hepsi başlık (tek seviye → h2); # işaretleri ve kapanış diyezleri atılır', () => {
    for (const d of ['#', '##', '###', '######']) expect(satirTipi(d + ' Başlık')).toEqual({ tip: 'baslik', metin: 'Başlık' })
    expect(satirTipi('## Başlık ##')).toEqual({ tip: 'baslik', metin: 'Başlık' })
    expect(satirTipi('### Başlık ###  ')).toEqual({ tip: 'baslik', metin: 'Başlık' })
    expect(satirTipi('## C# dili')).toEqual({ tip: 'baslik', metin: 'C# dili' })
    expect(satirTipi('## ##').tip).toBe('p')
  })
  it('boşluksuz #etiket, 7 diyez ve yalnız # başlık değildir', () => {
    expect(satirTipi('#etiket').tip).toBe('p')
    expect(satirTipi('####### x').tip).toBe('p')
    expect(satirTipi('#').tip).toBe('p')
    expect(satirTipi('##   ').tip).toBe('p')
  })
  it('HTML: h2/h3, kaçış korunur; özet # taşımaz', () => {
    expect(rehberHtml('## A <b>\n### B *c* ###', esc)).toBe('<h2>A &lt;b&gt;</h2><h2>B <em>c</em></h2>')
    expect(rehberOzet('## Başlık\nmetin\n### Alt')).toBe('Başlık metin Alt')
  })
})

describe('rehber: satır içi vurgu', () => {
  const t = (s: string) => satirParcalari(s).map((p) => `${p.t}:${p.v}`)
  it('*vurgu* → em; **kalın** → b; karışık', () => {
    expect(t('bu *önemli* bir şey')).toEqual(['text:bu ', 'em:önemli', 'text: bir şey'])
    expect(t('**kalın** ve *eğik*')).toEqual(['b:kalın', 'text: ve ', 'em:eğik'])
    expect(t('*baştan* başlar')).toEqual(['em:baştan', 'text: başlar'])
    expect(t('*iki söz* yan yana')).toEqual(['em:iki söz', 'text: yan yana'])
  })
  it('açılış koruması: x*y* z ve 2*3* vurgu olmaz; Unicode harf de kelime karakteridir', () => {
    expect(t('x*y* z')).toEqual(['text:x*y* z'])
    expect(t('a*b*')).toEqual(['text:a*b*'])
    expect(t('*x*ğ')).toEqual(['text:*x*ğ'])
    expect(t('ğ*x* y')).toEqual(['text:ğ*x* y'])
    expect(t('(*x*) ve *ç*')).toEqual(['text:(', 'em:x', 'text:) ve ', 'em:ç'])
  })
  it('2*3, 2 * 3, tek yıldız ve çift yıldız bozulmaz', () => {
    expect(t('2*3 = 6 ve 4*5 = 20')).toEqual(['text:2*3 = 6 ve 4*5 = 20'])
    expect(t('2 * 3 * 4')).toEqual(['text:2 * 3 * 4'])
    expect(t('a * b')).toEqual(['text:a * b'])
    expect(t('**a** *b* **c**')).toEqual(['b:a', 'text: ', 'em:b', 'text: ', 'b:c'])
  })
})

describe('rehber: HTML + özet', () => {
  it('hr, em, strong, ul üretir', () => {
    const h = rehberHtml('**🎓 Başlık:**\nmetin *vurgu* 2*3\n---\n* madde *x*\n* iki', esc)
    expect(h).toBe('<h2><strong>🎓 Başlık:</strong></h2><p>metin <em>vurgu</em> 2*3</p><hr><ul><li>madde <em>x</em></li><li>iki</li></ul>')
  })
  it('HTML kaçışı korunur (XSS yok)', () => {
    const h = rehberHtml('<script>alert(1)</script> *<b>x</b>* **"y"** & z', esc)
    expect(h).not.toContain('<script>')
    expect(h).not.toContain('<b>')
    expect(h).toContain('&lt;script&gt;')
    expect(h).toContain('<em>&lt;b&gt;x&lt;/b&gt;</em>')
    expect(h).toContain('<strong>&quot;y&quot;</strong>')
    expect(h).toContain('&amp; z')
  })
  it('rehberOzet: --- ve * işaretlerini taşımaz; 2*3 ve metin korunur', () => {
    const o = rehberOzet('**🎓 Bölüm:**\n---\nBu *çok* iyi 2*3.\n* madde bir\n***')
    expect(o).toBe('🎓 Bölüm: Bu çok iyi 2*3. madde bir')
    expect(o).not.toContain('---')
  })
})

// --- Eşlik: React ve prerender AYNI yapıyı üretmeli ---
function serialize(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return JSON.stringify(node.textContent)
  const el = node as Element
  return `<${el.tagName.toLowerCase()}>${Array.from(el.childNodes).map(serialize).join('')}</${el.tagName.toLowerCase()}>`
}

const REHBER = [
  'Türkiye\'deki adaylar için *kısa* tanıtım:',
  '',
  '**🎓 Bölüm Nedir:**',
  'Bilgisayar *sistemleri* tasarımı & "yönetimi" <b>x</b> 2*3.',
  '---',
  '**📚 Tipik Dersler:**',
  '*   Veri Yapıları',
  '* **Kalın** madde ve *vurgulu* kısım',
  '- Tire madde',
  '',
  'Türkiye\'de **Mühendis** olmak',          // eski prerender: h2, eski React: p
  '## Diyez Başlık',
  '### Alt *vurgulu* Başlık',
  '***',
  '**⚠️ Son:**',
  'Bitti.',
].join('\n')

describe('rehber: React ↔ prerender eşliği', () => {
  it('aynı yapı (etiket ağacı + metin) üretilir', async () => {
    apiFetch.mockResolvedValue({ name: 'Test', program_count: 0, content: REHBER, programs: [] })
    const { container } = render(
      <MemoryRouter initialEntries={['/bolum/test']}>
        <Routes><Route path="/bolum/:slug" element={<BolumDetay />} /></Routes>
      </MemoryRouter>,
    )
    await screen.findByRole('heading', { level: 1 })
    const card = container.querySelector('.card') as HTMLElement
    const disclaimer = card.lastElementChild as Element
    expect(disclaimer.tagName).toBe('P') // yapay zeka notu; karşılaştırmaya girmez
    disclaimer.remove()
    card.normalize()

    const ref = document.createElement('div')
    ref.innerHTML = rehberHtml(REHBER, esc)
    ref.normalize()

    expect(serialize(card)).toBe(serialize(ref))
    // sanity: gerçekten hr/em/h2 içeriyor
    expect(card.querySelectorAll('hr').length).toBe(2)
    expect(card.querySelectorAll('em').length).toBeGreaterThanOrEqual(3)
    expect(card.querySelectorAll('h2').length).toBe(5)
    expect(card.querySelectorAll('h3').length).toBe(0) // başlık sırası bozulmaz
    expect(container.querySelectorAll('h1').length).toBe(1) // rehber H1 üretmez (yalnız sayfa başlığı)
    expect(card.textContent).not.toContain('#')
    expect(card.textContent).not.toContain('---')
  })
})
