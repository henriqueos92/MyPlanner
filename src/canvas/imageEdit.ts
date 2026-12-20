import type { NotebookItemRow } from '@/infrastructure/supabase/database.types'
import type { CanvasImage, Rect } from './types'

/** Recorte em frações (0–1) da imagem original. */
export interface ImageCrop {
  x: number
  y: number
  w: number
  h: number
}

export type ImageEdit = Rect & { rotation: number; crop: ImageCrop }
export type CropHandle = 'move' | 'nw' | 'ne' | 'sw' | 'se'

export const FULL_CROP: ImageCrop = { x: 0, y: 0, w: 1, h: 1 }
const MIN_CROP = 0.05
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

/** Move/redimensiona o recorte mantendo-o dentro da imagem e com tamanho mínimo. */
export function dragCrop(start: ImageCrop, handle: CropHandle, dx: number, dy: number): ImageCrop {
  if (handle === 'move') return { ...start, x: clamp(start.x + dx, 0, 1 - start.w), y: clamp(start.y + dy, 0, 1 - start.h) }
  let { x, y } = start
  let right = start.x + start.w
  let bottom = start.y + start.h
  if (handle === 'nw' || handle === 'sw') x = clamp(start.x + dx, 0, right - MIN_CROP)
  if (handle === 'ne' || handle === 'se') right = clamp(right + dx, x + MIN_CROP, 1)
  if (handle === 'nw' || handle === 'ne') y = clamp(start.y + dy, 0, bottom - MIN_CROP)
  if (handle === 'sw' || handle === 'se') bottom = clamp(bottom + dy, y + MIN_CROP, 1)
  return { x, y, w: right - x, h: bottom - y }
}

/**
 * Caixa exibida na página para a imagem recortada e girada, com a largura pedida,
 * mantendo o centro atual e cabendo na página.
 */
export function fitImageBox(p: {
  naturalW: number
  naturalH: number
  crop: ImageCrop
  rotation: number
  width: number
  page: { width: number; height: number }
  center: { x: number; y: number }
}): Rect {
  const cw = p.crop.w * p.naturalW
  const ch = p.crop.h * p.naturalH
  const sideways = p.rotation % 180 !== 0
  const aspect = sideways ? cw / ch : ch / cw // altura / largura exibidas
  let w = Math.min(p.width, p.page.width)
  let h = w * aspect
  if (h > p.page.height) {
    h = p.page.height
    w = h / aspect
  }
  const x = clamp(p.center.x - w / 2, 0, Math.max(0, p.page.width - w))
  const y = clamp(p.center.y - h / 2, 0, Math.max(0, p.page.height - h))
  const r = (n: number) => Math.round(n * 100) / 100
  return { x: r(x), y: r(y), w: r(w), h: r(h) }
}

export function canvasImageFromItem(i: NotebookItemRow, src: string | null): CanvasImage {
  return {
    id: i.id,
    src,
    x: i.x,
    y: i.y,
    w: i.w,
    h: i.h,
    rotation: i.rotation ?? 0,
    crop: { x: i.crop_x ?? 0, y: i.crop_y ?? 0, w: i.crop_w ?? 1, h: i.crop_h ?? 1 },
  }
}
