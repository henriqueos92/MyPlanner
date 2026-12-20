import { getStroke } from 'perfect-freehand'
import { strokeBounds } from './geometry'
import { drawPageText, type SceneText } from './pageText'
import type { Camera, CanvasImage, CanvasStroke, PageBackground, Rect, StrokePoint } from './types'

export const PAPER = '#FFFFFF'
const RULE = '#DCE3DD'
const MARGIN = '#E8C9C4'
const SPACING = 32

/** Contorno do traço (perfect-freehand) → Path2D. */
export function strokeOutline(points: StrokePoint[], tool: CanvasStroke['tool'], width: number, live = false): Path2D {
  const hasPressure = points.some((p) => p.pressure !== 0.5 && p.pressure > 0)
  const outline = getStroke(
    points.map((p) => [p.x, p.y, p.pressure || 0.5]),
    tool === 'highlighter'
      ? { size: width, thinning: 0, smoothing: 0.5, streamline: 0.4, simulatePressure: false, last: !live, start: { cap: true }, end: { cap: true } }
      : { size: width, thinning: 0.55, smoothing: 0.5, streamline: 0.45, simulatePressure: !hasPressure, last: !live },
  )
  const path = new Path2D()
  if (outline.length === 0) return path
  path.moveTo(outline[0][0], outline[0][1])
  for (let i = 1; i < outline.length; i++) {
    const [x0, y0] = outline[i - 1]
    const [x1, y1] = outline[i]
    path.quadraticCurveTo(x0, y0, (x0 + x1) / 2, (y0 + y1) / 2)
  }
  path.closePath()
  return path
}

/** Cache de contornos por traço (invalidado quando o traço muda). */
export class PathCache {
  private cache = new Map<string, { key: CanvasStroke; path: Path2D }>()
  get(stroke: CanvasStroke): Path2D {
    const hit = this.cache.get(stroke.id)
    if (hit && hit.key === stroke) return hit.path
    const path = strokeOutline(stroke.points, stroke.tool, stroke.width)
    this.cache.set(stroke.id, { key: stroke, path })
    return path
  }
  prune(ids: Set<string>): void {
    for (const id of this.cache.keys()) if (!ids.has(id)) this.cache.delete(id)
  }
}

export function drawStroke(ctx: CanvasRenderingContext2D, stroke: CanvasStroke, path: Path2D): void {
  if (stroke.tool === 'highlighter') {
    ctx.save()
    ctx.globalAlpha = 0.5
    ctx.globalCompositeOperation = 'multiply'
    ctx.fillStyle = stroke.color
    ctx.fill(path)
    ctx.restore()
  } else {
    ctx.fillStyle = stroke.color
    ctx.fill(path)
  }
}

function drawBackground(ctx: CanvasRenderingContext2D, page: { width: number; height: number; background: PageBackground }, view: Rect) {
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, page.width, page.height)
  const x0 = Math.max(0, view.x)
  const x1 = Math.min(page.width, view.x + view.w)
  const y0 = Math.max(0, view.y)
  const y1 = Math.min(page.height, view.y + view.h)
  ctx.lineWidth = 1
  if (page.background === 'lined') {
    ctx.strokeStyle = RULE
    ctx.beginPath()
    for (let y = SPACING * 3; y < page.height; y += SPACING) {
      if (y < y0 || y > y1) continue
      ctx.moveTo(x0, y)
      ctx.lineTo(x1, y)
    }
    ctx.stroke()
    ctx.strokeStyle = MARGIN
    ctx.beginPath()
    ctx.moveTo(SPACING * 2.5, y0)
    ctx.lineTo(SPACING * 2.5, y1)
    ctx.stroke()
  } else if (page.background === 'grid') {
    ctx.strokeStyle = RULE
    ctx.beginPath()
    for (let y = SPACING; y < page.height; y += SPACING) {
      if (y < y0 || y > y1) continue
      ctx.moveTo(x0, y)
      ctx.lineTo(x1, y)
    }
    for (let x = SPACING; x < page.width; x += SPACING) {
      if (x < x0 || x > x1) continue
      ctx.moveTo(x, y0)
      ctx.lineTo(x, y1)
    }
    ctx.stroke()
  } else if (page.background === 'dotted') {
    ctx.fillStyle = '#C9D1CA'
    for (let y = SPACING; y < page.height; y += SPACING) {
      if (y < y0 - 2 || y > y1 + 2) continue
      for (let x = SPACING; x < page.width; x += SPACING) {
        if (x < x0 - 2 || x > x1 + 2) continue
        ctx.beginPath()
        ctx.arc(x, y, 1.4, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  }
}

export interface SceneInput {
  page: { width: number; height: number; background: PageBackground }
  strokes: CanvasStroke[]
  images: CanvasImage[]
  imageElements: Map<string, HTMLImageElement>
  hiddenIds: Set<string>
  camera: Camera
  cssWidth: number
  cssHeight: number
  dpr: number
  paths: PathCache
  /** Texto digitado da página (fica abaixo da tinta). */
  text?: SceneText
  /** Deslocamento temporário da seleção sendo arrastada. */
  dragging?: { ids: Set<string>; dx: number; dy: number }
}

/** Renderiza página, imagens e traços confirmados (camada base). */
export function renderScene(ctx: CanvasRenderingContext2D, s: SceneInput): void {
  const { camera, dpr } = s
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, s.cssWidth * dpr, s.cssHeight * dpr)
  ctx.setTransform(dpr * camera.scale, 0, 0, dpr * camera.scale, dpr * camera.x, dpr * camera.y)

  const view: Rect = {
    x: -camera.x / camera.scale,
    y: -camera.y / camera.scale,
    w: s.cssWidth / camera.scale,
    h: s.cssHeight / camera.scale,
  }

  ctx.save()
  ctx.shadowColor = 'rgba(52,58,53,0.12)'
  ctx.shadowBlur = 16 / camera.scale
  ctx.shadowOffsetY = 2 / camera.scale
  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, s.page.width, s.page.height)
  ctx.restore()

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, s.page.width, s.page.height)
  ctx.clip()
  drawBackground(ctx, s.page, view)

  for (const img of s.images) {
    if (s.hiddenIds.has(img.id)) continue
    const el = s.imageElements.get(img.id)
    const off = s.dragging?.ids.has(img.id) ? s.dragging : null
    const x = img.x + (off?.dx ?? 0)
    const y = img.y + (off?.dy ?? 0)
    if (el?.complete && el.naturalWidth) drawCanvasImage(ctx, el, { ...img, x, y })
    else {
      ctx.fillStyle = '#EAE7DF'
      ctx.fillRect(x, y, img.w, img.h)
    }
  }

  if (s.text) drawPageText(ctx, s.page, s.text, view)

  for (const stroke of s.strokes) {
    if (s.hiddenIds.has(stroke.id)) continue
    const b = strokeBounds(stroke.points, stroke.width)
    if (b.x > view.x + view.w || b.x + b.w < view.x || b.y > view.y + view.h || b.y + b.h < view.y) continue
    const off = s.dragging?.ids.has(stroke.id) ? s.dragging : null
    if (off) {
      ctx.save()
      ctx.translate(off.dx, off.dy)
      drawStroke(ctx, stroke, s.paths.get(stroke))
      ctx.restore()
    } else {
      drawStroke(ctx, stroke, s.paths.get(stroke))
    }
  }
  ctx.restore()
}

/** Desenha a imagem recortada e girada, preenchendo a caixa x/y/w/h (já girada). */
export function drawCanvasImage(ctx: CanvasRenderingContext2D, el: CanvasImageSource & { naturalWidth: number; naturalHeight: number }, img: CanvasImage): void {
  const crop = img.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const rotation = (((img.rotation ?? 0) % 360) + 360) % 360
  const sideways = rotation === 90 || rotation === 270
  const dw = sideways ? img.h : img.w
  const dh = sideways ? img.w : img.h
  ctx.save()
  ctx.translate(img.x + img.w / 2, img.y + img.h / 2)
  if (rotation) ctx.rotate((rotation * Math.PI) / 180)
  ctx.drawImage(
    el,
    crop.x * el.naturalWidth,
    crop.y * el.naturalHeight,
    crop.w * el.naturalWidth,
    crop.h * el.naturalHeight,
    -dw / 2,
    -dh / 2,
    dw,
    dh,
  )
  ctx.restore()
}
