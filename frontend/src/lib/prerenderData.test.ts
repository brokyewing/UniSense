import { describe, it, expect, beforeEach } from 'vitest'
import { jsonGom, jsonGuvenli, jsonOku } from './prerenderData'

const SALDIRI = {
  a: '</script><script id="xss">window.__xss = 1</script>',
  b: '<!-- <script>',
  c: 'A&B <b>x</b> "q" \'s\'',
  d: 'satir\u2028ayraci\u2029',
  e: { f: ['</SCRIPT>', '\\u003c'] },
}

describe('prerender JSON gömme (XSS)', () => {
  beforeEach(() => { document.body.innerHTML = '' })

  it('ham `<` içermez: </script> ve <!-- ile kırılamaz', () => {
    const s = jsonGuvenli(SALDIRI)
    expect(s).not.toContain('<')
    expect(s).not.toContain('>')
    expect(s).not.toContain('&')
    expect(s).toContain('\\u003c/script\\u003e')
    expect(s).toContain('\\u003c!--')
  })

  it('HTML olarak ayrıştırılınca tek <script> oluşur, enjekte betik YOK, veri aynen geri okunur', () => {
    document.body.innerHTML = `<div id="root"><h1>x</h1></div>${jsonGom('prerender-test', SALDIRI)}`
    expect(document.querySelectorAll('script').length).toBe(1)
    expect(document.getElementById('xss')).toBeNull()
    expect(document.body.innerHTML.split('</script>').length - 1).toBe(1)
    expect(jsonOku('prerender-test')).toEqual(SALDIRI)
  })

  it('jsonOku: yok / bozuk JSON → null', () => {
    expect(jsonOku('yok')).toBeNull()
    document.body.innerHTML = '<script type="application/json" id="bozuk">{not json</script>'
    expect(jsonOku('bozuk')).toBeNull()
  })

  it('geçersiz id (öznitelik enjeksiyonu) reddedilir', () => {
    expect(() => jsonGom('a" onload="x', {})).toThrow()
    expect(() => jsonGom('Büyük', {})).toThrow()
  })
})
