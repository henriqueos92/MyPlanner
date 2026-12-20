/** Tipos do editor de escrita manual. Coordenadas sempre lógicas da página (independentes da tela). */

export interface StrokePoint {
  x: number
  y: number
  pressure: number
  /** ms desde o início do traço */
  time: number
}

export type StrokeTool = 'pen' | 'highlighter' | 'eraser'
export type EditorTool = 'pen' | 'highlighter' | 'eraser' | 'select' | 'hand'
export type PageBackground = 'blank' | 'lined' | 'grid' | 'dotted'

export interface CanvasStroke {
  id: string
  tool: StrokeTool
  color: string
  width: number
  points: StrokePoint[]
  sortOrder: number
}

export interface CanvasImage {
  id: string
  src: string | null // URL local (blob) ou assinada; null enquanto carrega
  x: number
  y: number
  w: number
  h: number
  /** Giro em graus (0, 90, 180, 270). */
  rotation?: number
  /** Recorte na imagem original, em frações (0–1). Ausente = imagem inteira. */
  crop?: { x: number; y: number; w: number; h: number }
}

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Camera {
  scale: number
  x: number // deslocamento em px de tela
  y: number
}

/** Comandos do histórico (undo/redo) — cada um vira operações de sincronização. */
export type CanvasCommand =
  | { type: 'add'; strokes: CanvasStroke[] }
  | { type: 'remove'; strokes: CanvasStroke[] }
  | { type: 'move'; strokeIds: string[]; imageIds: string[]; dx: number; dy: number }

/** Formato compacto persistido: [x, y, pressão, tempo]. */
export type PackedPoint = [number, number, number, number]

export function packPoints(points: StrokePoint[]): PackedPoint[] {
  return points.map((p) => [round(p.x, 2), round(p.y, 2), round(p.pressure, 3), Math.round(p.time)])
}

export function unpackPoints(points: PackedPoint[]): StrokePoint[] {
  return points.map(([x, y, pressure, time]) => ({ x, y, pressure: pressure ?? 0.5, time: time ?? 0 }))
}

function round(n: number, digits: number): number {
  const f = 10 ** digits
  return Math.round(n * f) / f
}
