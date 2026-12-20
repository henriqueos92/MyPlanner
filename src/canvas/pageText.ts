/**
 * Texto digitado na folha do caderno, alinhado às pautas.
 *
 * A mesma geometria é usada em dois lugares:
 *  - na folha editável (textarea por cima do desenho, modo "Texto");
 *  - no canvas (modo "Escrita"), para o texto continuar visível junto da tinta.
 * Por isso todas as medidas estão em coordenadas lógicas da página.
 */
import type { PageBackground } from './types'

/** Distância entre pautas (igual ao CanvasRenderer). */
export const LINE_SPACING = 32
/** Primeira pauta da folha pautada. */
export const FIRST_RULE = LINE_SPACING * 3
/** Linha vertical da margem na folha pautada. */
export const MARGIN_RULE = LINE_SPACING * 2.5

export type PageTextFont = 'hand' | 'script' | 'sans' | 'serif'

export interface PageTextFontDef {
  value: PageTextFont
  label: string
  family: string
  /** Tamanho em px lógicos (escolhido para caber entre duas pautas). */
  size: number
}

export const PAGE_TEXT_FONTS: readonly PageTextFontDef[] = [
  { value: 'hand', label: 'Manuscrita', family: "'Caveat', 'Bradley Hand', cursive", size: 28 },
  { value: 'script', label: 'Cursiva', family: "'Dancing Script', 'Snell Roundhand', cursive", size: 24 },
  { value: 'sans', label: 'Arial', family: "Arial, 'Helvetica Neue', Helvetica, sans-serif", size: 20 },
  { value: 'serif', label: 'Serifada', family: "Georgia, 'Times New Roman', serif", size: 20 },
]

export const DEFAULT_TEXT_FONT: PageTextFont = 'hand'

export function fontDef(font: string | null | undefined): PageTextFontDef {
  return PAGE_TEXT_FONTS.find((f) => f.value === font) ?? PAGE_TEXT_FONTS[0]
}

export function cssFont(def: PageTextFontDef): string {
  return `${def.size}px ${def.family}`
}

/** Tinta do texto digitado (mesma do primeiro tom de caneta). */
export const TEXT_INK = '#2B2B2B'

/**
 * Caixa do texto na página. Cada linha ocupa exatamente um intervalo entre pautas:
 * a linha i vai de `top + i·LINE_SPACING` até a pauta seguinte, onde as letras "assentam".
 */
export function textBox(page: { width: number; height: number; background: PageBackground }) {
  const lined = page.background === 'lined'
  const left = lined ? MARGIN_RULE + 14 : LINE_SPACING * 2
  const right = page.width - LINE_SPACING * 1.5
  const top = FIRST_RULE - LINE_SPACING
  return { left, top, width: right - left, height: page.height - top - LINE_SPACING }
}

/**
 * Posição da linha de base dentro de uma linha de LINE_SPACING de altura — mesma regra
 * do CSS (meia entrelinha acima, depois a ascendente), para o canvas coincidir com o textarea.
 */
export function baselineOffset(ascent: number, descent: number): number {
  return (LINE_SPACING - (ascent + descent)) / 2 + ascent
}

/**
 * Quebra o texto como um textarea com `white-space: pre-wrap; overflow-wrap: break-word`:
 * respeita quebras de linha digitadas, quebra entre palavras e parte palavras maiores que a linha.
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = []
  for (const paragraph of text.split('\n')) {
    if (paragraph === '') {
      out.push('')
      continue
    }
    let line = ''
    for (const token of paragraph.split(/(\s+)/)) {
      if (token === '') continue
      const candidate = line + token
      if (measure(candidate) <= maxWidth || line === '') {
        if (measure(candidate) <= maxWidth) {
          line = candidate
          continue
        }
        // palavra maior que a linha inteira: parte por caracteres
        let chunk = ''
        for (const ch of candidate) {
          if (measure(chunk + ch) > maxWidth && chunk) {
            out.push(chunk)
            chunk = ch
          } else chunk += ch
        }
        line = chunk
        continue
      }
      out.push(line.replace(/\s+$/, ''))
      line = /^\s+$/.test(token) ? '' : token
      if (measure(line) > maxWidth) {
        let chunk = ''
        for (const ch of line) {
          if (measure(chunk + ch) > maxWidth && chunk) {
            out.push(chunk)
            chunk = ch
          } else chunk += ch
        }
        line = chunk
      }
    }
    out.push(line)
  }
  return out
}

export interface SceneText {
  body: string
  font: PageTextFont
}

/** Desenha o texto da página no canvas (coordenadas lógicas já aplicadas ao contexto). */
export function drawPageText(
  ctx: CanvasRenderingContext2D,
  page: { width: number; height: number; background: PageBackground },
  text: SceneText,
  view: { y: number; h: number },
): void {
  if (!text.body.trim()) return
  const def = fontDef(text.font)
  const box = textBox(page)
  ctx.save()
  ctx.font = cssFont(def)
  ctx.fillStyle = TEXT_INK
  ctx.textBaseline = 'alphabetic'
  const m = ctx.measureText('Hg')
  const base = baselineOffset(m.fontBoundingBoxAscent || def.size * 0.8, m.fontBoundingBoxDescent || def.size * 0.25)
  const lines = wrapText(text.body, box.width, (s) => ctx.measureText(s).width)
  for (let i = 0; i < lines.length; i++) {
    const top = box.top + i * LINE_SPACING
    if (top > box.top + box.height) break
    if (top + LINE_SPACING < view.y || top > view.y + view.h) continue
    if (lines[i]) ctx.fillText(lines[i], box.left, top + base)
  }
  ctx.restore()
}

/** Garante que as fontes do texto estejam carregadas antes de desenhar no canvas. */
export function loadPageFont(font: PageTextFont): Promise<unknown> {
  if (typeof document === 'undefined' || !document.fonts?.load) return Promise.resolve()
  return document.fonts.load(cssFont(fontDef(font)), 'Ag').catch(() => undefined)
}
