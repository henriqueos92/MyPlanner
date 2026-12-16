import type { CanvasStroke, Rect, StrokePoint } from './types'

export function strokeBounds(points: Pick<StrokePoint, 'x' | 'y'>[], pad = 0): Rect {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const p of points) {
    if (p.x < minX) minX = p.x
    if (p.y < minY) minY = p.y
    if (p.x > maxX) maxX = p.x
    if (p.y > maxY) maxY = p.y
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: 0, h: 0 }
  return { x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h
}

export function rectContains(r: Rect, x: number, y: number): boolean {
  return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h
}

export function unionRects(rects: Rect[]): Rect | null {
  if (!rects.length) return null
  const minX = Math.min(...rects.map((r) => r.x))
  const minY = Math.min(...rects.map((r) => r.y))
  const maxX = Math.max(...rects.map((r) => r.x + r.w))
  const maxY = Math.max(...rects.map((r) => r.y + r.h))
  return { x: minX, y: minY, w: maxX - minX, h: maxY - minY }
}

/** Distância de um ponto a um segmento. */
export function distanceToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len2 = dx * dx + dy * dy
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  const cx = ax + t * dx
  const cy = ay + t * dy
  return Math.hypot(px - cx, py - cy)
}

/** O ponto (com raio) toca o traço? Usado pela borracha. */
export function hitStroke(stroke: CanvasStroke, x: number, y: number, radius: number): boolean {
  const reach = radius + stroke.width / 2
  const b = strokeBounds(stroke.points, reach)
  if (!rectContains(b, x, y)) return false
  const pts = stroke.points
  if (pts.length === 1) return Math.hypot(pts[0].x - x, pts[0].y - y) <= reach
  for (let i = 1; i < pts.length; i++) {
    if (distanceToSegment(x, y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= reach) return true
  }
  return false
}

/** Ponto dentro de polígono (ray casting) — seleção por laço. */
export function pointInPolygon(x: number, y: number, poly: { x: number; y: number }[]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x
    const yi = poly[i].y
    const xj = poly[j].x
    const yj = poly[j].y
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/** Um traço é selecionado pelo laço se a maior parte dos seus pontos estiver dentro. */
export function strokeInLasso(stroke: CanvasStroke, lasso: { x: number; y: number }[]): boolean {
  if (lasso.length < 3) return false
  const step = Math.max(1, Math.floor(stroke.points.length / 20))
  let inside = 0
  let total = 0
  for (let i = 0; i < stroke.points.length; i += step) {
    total++
    if (pointInPolygon(stroke.points[i].x, stroke.points[i].y, lasso)) inside++
  }
  return inside / total >= 0.6
}

/** Ramer–Douglas–Peucker preservando pressão/tempo dos pontos mantidos. */
export function simplify(points: StrokePoint[], epsilon: number): StrokePoint[] {
  if (points.length <= 2) return points.slice()
  const keep = new Uint8Array(points.length)
  keep[0] = 1
  keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [start, end] = stack.pop()!
    let maxDist = 0
    let index = -1
    for (let i = start + 1; i < end; i++) {
      const d = distanceToSegment(points[i].x, points[i].y, points[start].x, points[start].y, points[end].x, points[end].y)
      if (d > maxDist) {
        maxDist = d
        index = i
      }
    }
    if (index !== -1 && maxDist > epsilon) {
      keep[index] = 1
      stack.push([start, index], [index, end])
    }
  }
  return points.filter((_, i) => keep[i])
}

export function translateStroke(stroke: CanvasStroke, dx: number, dy: number): CanvasStroke {
  return { ...stroke, points: stroke.points.map((p) => ({ ...p, x: p.x + dx, y: p.y + dy })) }
}
