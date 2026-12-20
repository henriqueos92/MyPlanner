import { describe, expect, it } from 'vitest'
import { FIRST_RULE, LINE_SPACING, baselineOffset, fontDef, textBox, wrapText } from '@/canvas/pageText'

// Largura "monoespaçada": cada caractere mede 10.
const mono = (s: string) => s.length * 10

describe('texto na folha do caderno', () => {
  it('quebra entre palavras sem passar da largura', () => {
    expect(wrapText('um dois tres quatro', 90, mono)).toEqual(['um dois', 'tres', 'quatro'])
  })
  it('mantém quebras de linha e linhas vazias digitadas', () => {
    expect(wrapText('a\n\nb', 100, mono)).toEqual(['a', '', 'b'])
  })
  it('parte palavra maior que a linha', () => {
    expect(wrapText('abcdefghij', 40, mono)).toEqual(['abcd', 'efgh', 'ij'])
  })
  it('cada linha de texto cai exatamente entre duas pautas', () => {
    const box = textBox({ width: 1000, height: 1414, background: 'lined' })
    // a linha 0 termina na primeira pauta; a linha i termina na pauta i+1
    expect(box.top + LINE_SPACING).toBe(FIRST_RULE)
    expect(box.left).toBeGreaterThan(LINE_SPACING * 2.5) // depois da margem vermelha
    // linha de base dentro do intervalo, perto da pauta de baixo
    const base = baselineOffset(22, 7)
    expect(base).toBeGreaterThan(LINE_SPACING / 2)
    expect(base).toBeLessThan(LINE_SPACING)
  })
  it('fonte desconhecida volta para a manuscrita', () => {
    expect(fontDef('xyz').value).toBe('hand')
    expect(fontDef('sans').family).toContain('Arial')
  })
})
