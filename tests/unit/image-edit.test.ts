import { describe, expect, it } from 'vitest'
import { dragCrop, fitImageBox, FULL_CROP } from '@/canvas/imageEdit'
import { workspaceSchema } from '@/schemas/workspace'

describe('ajuste de imagem do caderno', () => {
  it('recorte não sai da imagem e tem tamanho mínimo', () => {
    expect(dragCrop(FULL_CROP, 'nw', 0.2, 0.1)).toEqual({ x: 0.2, y: 0.1, w: 0.8, h: 0.9 })
    expect(dragCrop(FULL_CROP, 'se', 0.5, 0.5)).toEqual(FULL_CROP)
    const tiny = dragCrop(FULL_CROP, 'se', -2, -2)
    expect(tiny.w).toBeCloseTo(0.05)
    const moved = dragCrop({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, 'move', 0.9, -0.9)
    expect(moved).toEqual({ x: 0.5, y: 0, w: 0.5, h: 0.5 })
  })
  it('girar 90° troca a proporção e mantém o centro', () => {
    const page = { width: 1000, height: 1414 }
    const box = fitImageBox({ naturalW: 800, naturalH: 400, crop: FULL_CROP, rotation: 90, width: 200, page, center: { x: 500, y: 500 } })
    expect(box).toEqual({ x: 400, y: 300, w: 200, h: 400 })
    const cropped = fitImageBox({ naturalW: 800, naturalH: 400, crop: { x: 0, y: 0, w: 0.5, h: 1 }, rotation: 0, width: 300, page, center: { x: 500, y: 500 } })
    expect(cropped.h).toBe(300) // recorte 400×400 → quadrado
  })
  it('não passa do tamanho da página', () => {
    const box = fitImageBox({ naturalW: 100, naturalH: 1000, crop: FULL_CROP, rotation: 0, width: 900, page: { width: 1000, height: 1414 }, center: { x: 0, y: 0 } })
    expect(box.h).toBe(1414)
    expect(box.x).toBe(0)
  })
})

describe('workspace', () => {
  it('só o nome é obrigatório; ícones desconhecidos e vazios têm padrão', () => {
    const v = workspaceSchema.parse({ name: 'Casa', description: undefined, type: 'professional', color: '', icon: '' })
    expect(v).toMatchObject({ name: 'Casa', description: '', color: '#A3B5A5', icon: 'folder' })
    expect(workspaceSchema.parse({ name: 'Eu', description: '', type: 'professional', color: '#536B5B', icon: 'user' }).icon).toBe('user')
    expect(workspaceSchema.safeParse({ name: ' ', description: '', type: 'professional', color: '#536B5B', icon: 'user' }).success).toBe(false)
  })
})
