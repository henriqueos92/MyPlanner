import { describe, expect, it } from 'vitest'
import { CanvasHistory } from '@/canvas/CanvasHistory'
import { hitStroke, pointInPolygon, simplify, strokeBounds, strokeInLasso } from '@/canvas/geometry'
import { MAX_POINTS, StrokeManager } from '@/canvas/StrokeManager'
import { packPoints, unpackPoints, type CanvasStroke, type StrokePoint } from '@/canvas/types'

const line = (x1: number, y1: number, x2: number, y2: number, n = 20): StrokePoint[] =>
  Array.from({ length: n }, (_, i) => ({ x: x1 + ((x2 - x1) * i) / (n - 1), y: y1 + ((y2 - y1) * i) / (n - 1), pressure: 0.5, time: i * 8 }))

const stroke = (id: string, points: StrokePoint[], sortOrder = 1): CanvasStroke => ({ id, tool: 'pen', color: '#343A35', width: 2, points, sortOrder })

describe('geometria', () => {
  it('limites e acerto da borracha consideram a espessura', () => {
    const s = stroke('a', line(0, 0, 100, 0))
    expect(strokeBounds(s.points)).toEqual({ x: 0, y: 0, w: 100, h: 0 })
    expect(hitStroke(s, 50, 3, 2)).toBe(true) // raio 2 + metade da espessura 1
    expect(hitStroke(s, 50, 10, 2)).toBe(false)
  })

  it('simplificação remove pontos colineares e preserva curvas', () => {
    expect(simplify(line(0, 0, 100, 0, 50), 0.25)).toHaveLength(2)
    const curve = Array.from({ length: 50 }, (_, i) => ({ x: i, y: Math.sin(i / 5) * 20, pressure: 0.5, time: i }))
    const s = simplify(curve, 0.25)
    expect(s.length).toBeGreaterThan(10)
    expect(s.length).toBeLessThan(50)
  })

  it('laço seleciona traços majoritariamente dentro', () => {
    const square = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ]
    expect(pointInPolygon(50, 50, square)).toBe(true)
    expect(pointInPolygon(150, 50, square)).toBe(false)
    expect(strokeInLasso(stroke('in', line(10, 10, 90, 90)), square)).toBe(true)
    expect(strokeInLasso(stroke('out', line(90, 90, 300, 300)), square)).toBe(false)
  })

  it('compacta e restaura pontos (formato persistido)', () => {
    const pts = [{ x: 1.23456, y: 2.5, pressure: 0.71234, time: 15.6 }]
    expect(packPoints(pts)).toEqual([[1.23, 2.5, 0.712, 16]])
    expect(unpackPoints(packPoints(pts))[0]).toEqual({ x: 1.23, y: 2.5, pressure: 0.712, time: 16 })
  })
})

describe('gerenciador de traços e histórico', () => {
  it('finaliza com simplificação e limite de pontos', () => {
    const many = Array.from({ length: 20000 }, (_, i) => ({ x: i, y: Math.sin(i) * 50, pressure: 0.5, time: i }))
    const s = StrokeManager.finalize('x', 'pen', '#000000', 2, many, 1)!
    expect(s.points.length).toBeLessThanOrEqual(MAX_POINTS + 1)
    expect(StrokeManager.finalize('y', 'pen', '#000000', 2, [], 1)).toBeNull()
  })

  it('desfazer e refazer adição, remoção e movimento', () => {
    const m = new StrokeManager()
    const h = new CanvasHistory()
    const a = stroke('a', line(0, 0, 10, 10))
    const add = { type: 'add' as const, strokes: [a] }
    m.apply(add)
    h.push(add)
    const move = { type: 'move' as const, strokeIds: ['a'], imageIds: [], dx: 5, dy: 0 }
    m.apply(move)
    h.push(move)
    expect(m.get('a')!.points[0].x).toBe(5)

    m.apply(h.undo()!)
    expect(m.get('a')!.points[0].x).toBe(0)
    m.apply(h.undo()!)
    expect(m.size).toBe(0)
    expect(h.canUndo).toBe(false)

    m.apply(h.redo()!)
    expect(m.size).toBe(1)
    m.apply(h.redo()!)
    expect(m.get('a')!.points[0].x).toBe(5)
    expect(h.canRedo).toBe(false)
  })

  it('nova ação limpa o refazer', () => {
    const h = new CanvasHistory()
    h.push({ type: 'add', strokes: [] })
    h.undo()
    expect(h.canRedo).toBe(true)
    h.push({ type: 'add', strokes: [] })
    expect(h.canRedo).toBe(false)
  })

  it('borracha encontra só traços tocados', () => {
    const m = new StrokeManager()
    m.load([stroke('a', line(0, 0, 100, 0)), stroke('b', line(0, 50, 100, 50))])
    expect(m.hit(50, 1, 3).map((s) => s.id)).toEqual(['a'])
    expect(m.nextSortOrder()).toBe(2)
  })
})
