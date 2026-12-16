import { hitStroke, simplify, strokeBounds, rectsIntersect, translateStroke } from './geometry'
import type { CanvasCommand, CanvasStroke, Rect, StrokePoint, StrokeTool } from './types'

/** Limite de pontos por traço (o banco aceita até 20000). */
export const MAX_POINTS = 5000

/**
 * Estado dos traços de uma página em memória, com aplicação de comandos.
 * É a fonte da renderização; a persistência acontece fora (comandos → operações).
 */
export class StrokeManager {
  private strokes = new Map<string, CanvasStroke>()

  load(strokes: CanvasStroke[]): void {
    this.strokes = new Map(strokes.map((s) => [s.id, s]))
  }

  all(): CanvasStroke[] {
    return [...this.strokes.values()].sort((a, b) => a.sortOrder - b.sortOrder)
  }

  get(id: string): CanvasStroke | undefined {
    return this.strokes.get(id)
  }

  get size(): number {
    return this.strokes.size
  }

  nextSortOrder(): number {
    let max = 0
    for (const s of this.strokes.values()) if (s.sortOrder > max) max = s.sortOrder
    return max + 1
  }

  /** Finaliza um traço desenhado: simplifica e limita pontos. */
  static finalize(
    id: string,
    tool: StrokeTool,
    color: string,
    width: number,
    raw: StrokePoint[],
    sortOrder: number,
  ): CanvasStroke | null {
    if (raw.length === 0) return null
    let points = simplify(raw, 0.25)
    if (points.length > MAX_POINTS) {
      const step = Math.ceil(points.length / MAX_POINTS)
      points = points.filter((_, i) => i % step === 0 || i === points.length - 1)
    }
    return { id, tool, color, width, points, sortOrder }
  }

  apply(command: CanvasCommand): void {
    switch (command.type) {
      case 'add':
        for (const s of command.strokes) this.strokes.set(s.id, s)
        break
      case 'remove':
        for (const s of command.strokes) this.strokes.delete(s.id)
        break
      case 'move':
        for (const id of command.strokeIds) {
          const s = this.strokes.get(id)
          if (s) this.strokes.set(id, translateStroke(s, command.dx, command.dy))
        }
        break
    }
  }

  /** Traços tocados pela borracha no ponto. */
  hit(x: number, y: number, radius: number): CanvasStroke[] {
    return this.all().filter((s) => s.tool !== 'eraser' && hitStroke(s, x, y, radius))
  }

  /** Traços visíveis numa área (culling na renderização). */
  inRect(rect: Rect): CanvasStroke[] {
    return this.all().filter((s) => rectsIntersect(strokeBounds(s.points, s.width), rect))
  }
}
