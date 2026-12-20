import { loadPageFont, type SceneText } from './pageText'
import { CanvasHistory } from './CanvasHistory'
import { drawStroke, PathCache, renderScene, strokeOutline } from './CanvasRenderer'
import { rectContains, strokeBounds, strokeInLasso, unionRects } from './geometry'
import { StrokeManager } from './StrokeManager'
import type { Camera, CanvasCommand, CanvasImage, CanvasStroke, EditorTool, PageBackground, Rect, StrokePoint } from './types'

export interface EngineCallbacks {
  /** Comando confirmado (novo, desfeito ou refeito) para persistir. */
  onCommand: (command: CanvasCommand) => void
  onStateChange?: (state: EngineState) => void
  /** Imagens excluídas pela seleção (fora do histórico de desfazer). */
  onRemoveImages?: (ids: string[]) => void
}

export interface EngineState {
  canUndo: boolean
  canRedo: boolean
  selectionCount: number
  zoom: number
  penDetected: boolean
  /** Imagem selecionada sozinha (para editar: tamanho, recorte, giro). */
  selectedImageId: string | null
}

const MIN_ZOOM = 0.25
const MAX_ZOOM = 6
const ERASER_RADIUS = 10

type Gesture =
  | { kind: 'draw'; pointerId: number; points: StrokePoint[]; start: number }
  | { kind: 'erase'; pointerId: number; hits: Map<string, CanvasStroke> }
  | { kind: 'lasso'; pointerId: number; points: { x: number; y: number }[] }
  | { kind: 'drag-selection'; pointerId: number; startX: number; startY: number; dx: number; dy: number }
  | { kind: 'pan'; pointerId: number; lastX: number; lastY: number }
  | { kind: 'pinch'; ids: [number, number]; startDist: number; startScale: number; startMid: { x: number; y: number }; startCam: Camera }

/**
 * Motor do editor de escrita manual (Pointer Events).
 * - Caneta (Apple Pencil) desenha; com caneta detectada, o dedo só navega (rejeição da palma).
 * - Dois dedos: zoom em pinça e deslocamento. Roda do mouse: rolagem; Ctrl/⌘ + roda: zoom.
 * - Coordenadas lógicas da página; renderização em alta resolução (devicePixelRatio).
 * Não usa PencilKit (indisponível na web): sem toque duplo na caneta nem predição nativa.
 */
export class CanvasEngine {
  readonly strokes = new StrokeManager()
  private readonly history = new CanvasHistory()
  private readonly paths = new PathCache()
  private readonly base: HTMLCanvasElement
  private readonly overlay: HTMLCanvasElement
  private readonly resizeObserver: ResizeObserver
  private readonly pointers = new Map<number, { x: number; y: number; type: string }>()
  private images: CanvasImage[] = []
  private imageElements = new Map<string, HTMLImageElement>()
  private page = { width: 1000, height: 1414, background: 'lined' as PageBackground }
  private text: SceneText | undefined
  private camera: Camera = { scale: 1, x: 0, y: 0 }
  private cssWidth = 0
  private cssHeight = 0
  private gesture: Gesture | null = null
  private selection = { strokeIds: new Set<string>(), imageIds: new Set<string>() }
  private hidden = new Set<string>()
  private frame = 0
  private baseDirty = true
  private overlayDirty = true
  private penDetected = false
  private fitted = false

  tool: EditorTool = 'pen'
  color = '#343A35'
  width = 3
  readOnly = false
  fingerDraws = false

  private readonly container: HTMLElement
  private readonly callbacks: EngineCallbacks

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container
    this.callbacks = callbacks
    this.base = this.makeCanvas()
    this.overlay = this.makeCanvas()
    this.overlay.style.touchAction = 'none'
    container.append(this.base, this.overlay)
    this.overlay.addEventListener('pointerdown', this.onPointerDown)
    this.overlay.addEventListener('pointermove', this.onPointerMove)
    this.overlay.addEventListener('pointerup', this.onPointerUp)
    this.overlay.addEventListener('pointercancel', this.onPointerUp)
    this.overlay.addEventListener('wheel', this.onWheel, { passive: false })
    // Safari: evita seleção de texto/lupa ao segurar.
    this.overlay.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false })
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.resize()
  }

  destroy(): void {
    cancelAnimationFrame(this.frame)
    this.resizeObserver.disconnect()
    this.base.remove()
    this.overlay.remove()
  }

  // ------------------------------------------------------------- dados

  setPage(page: { width: number; height: number; background: PageBackground }): void {
    const sizeChanged = page.width !== this.page.width || page.height !== this.page.height
    this.page = page
    if (sizeChanged) this.fitted = false
    this.fitIfNeeded()
    this.invalidate()
  }

  /** Texto digitado da página, desenhado sob a tinta (some quando vazio). */
  setText(text: SceneText | undefined): void {
    this.text = text
    this.invalidate()
    if (text?.body.trim()) void loadPageFont(text.font).then(() => this.invalidate())
  }

  /** Atualiza traços vindos do banco local (não mexe no histórico). */
  setStrokes(strokes: CanvasStroke[]): void {
    this.strokes.load(strokes)
    this.paths.prune(new Set(strokes.map((s) => s.id)))
    for (const id of [...this.selection.strokeIds]) if (!this.strokes.get(id)) this.selection.strokeIds.delete(id)
    this.invalidate()
  }

  setImages(images: CanvasImage[]): void {
    this.images = images
    const ids = new Set(images.map((i) => i.id))
    const before = this.selection.imageIds.size
    for (const id of [...this.selection.imageIds]) if (!ids.has(id)) this.selection.imageIds.delete(id)
    if (this.selection.imageIds.size !== before) this.emitState()
    for (const img of images) {
      if (!img.src) continue
      const existing = this.imageElements.get(img.id)
      if (existing?.src === img.src) continue
      const el = new Image()
      el.decoding = 'async'
      el.onload = () => this.invalidate()
      el.src = img.src
      this.imageElements.set(img.id, el)
    }
    this.invalidate()
  }

  // ------------------------------------------------------------- comandos

  private commit(command: CanvasCommand, record = true): void {
    this.strokes.apply(command)
    if (command.type === 'move') {
      this.images = this.images.map((img) =>
        command.imageIds.includes(img.id) ? { ...img, x: img.x + command.dx, y: img.y + command.dy } : img,
      )
    }
    if (record) this.history.push(command)
    this.callbacks.onCommand(command)
    this.invalidate()
    this.emitState()
  }

  undo(): void {
    const cmd = this.history.undo()
    if (cmd) this.commit(cmd, false)
    this.emitState()
  }

  redo(): void {
    const cmd = this.history.redo()
    if (cmd) this.commit(cmd, false)
    this.emitState()
  }

  deleteSelection(): void {
    const strokes = [...this.selection.strokeIds].map((id) => this.strokes.get(id)).filter(Boolean) as CanvasStroke[]
    const imageIds = [...this.selection.imageIds]
    this.clearSelection()
    if (strokes.length) this.commit({ type: 'remove', strokes })
    if (imageIds.length) {
      this.images = this.images.filter((i) => !imageIds.includes(i.id))
      this.callbacks.onRemoveImages?.(imageIds)
      this.invalidate()
    }
  }

  clearSelection(): void {
    this.selection = { strokeIds: new Set(), imageIds: new Set() }
    this.overlayDirty = true
    this.schedule()
    this.emitState()
  }

  setTool(tool: EditorTool): void {
    this.tool = tool
    if (tool !== 'select') this.clearSelection()
  }

  // ------------------------------------------------------------- câmera

  fitToWidth(): void {
    if (!this.cssWidth) return
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, (this.cssWidth - 32) / this.page.width))
    this.camera = { scale, x: (this.cssWidth - this.page.width * scale) / 2, y: 16 }
    this.fitted = true
    this.invalidate()
    this.emitState()
  }

  zoomBy(factor: number, cx = this.cssWidth / 2, cy = this.cssHeight / 2): void {
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, this.camera.scale * factor))
    const wx = (cx - this.camera.x) / this.camera.scale
    const wy = (cy - this.camera.y) / this.camera.scale
    this.camera = { scale, x: cx - wx * scale, y: cy - wy * scale }
    this.clampCamera()
    this.invalidate()
    this.emitState()
  }

  private clampCamera(): void {
    const { scale } = this.camera
    const w = this.page.width * scale
    const h = this.page.height * scale
    const marginX = Math.max(80, (this.cssWidth - w) / 2)
    const marginY = 80
    this.camera.x = Math.min(marginX, Math.max(this.cssWidth - w - marginX, this.camera.x))
    if (w < this.cssWidth) this.camera.x = (this.cssWidth - w) / 2
    this.camera.y = Math.min(marginY, Math.max(this.cssHeight - h - marginY, this.camera.y))
  }

  /** Converte coordenadas da tela (CSS px relativos ao canvas) para a página. */
  toWorld(sx: number, sy: number): { x: number; y: number } {
    return { x: (sx - this.camera.x) / this.camera.scale, y: (sy - this.camera.y) / this.camera.scale }
  }

  /** Centro visível da página (para inserir imagens). */
  visibleCenter(): { x: number; y: number } {
    return this.toWorld(this.cssWidth / 2, this.cssHeight / 2)
  }

  // ------------------------------------------------------------- entrada

  private local(e: PointerEvent | WheelEvent) {
    const r = this.overlay.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  private isNavigationPointer(e: PointerEvent): boolean {
    if (this.tool === 'hand') return true
    if (e.pointerType === 'touch') return this.penDetected || !this.fingerDraws
    return e.button === 1
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.pointerType === 'pen' && !this.penDetected) {
      this.penDetected = true
      this.emitState()
    }
    const p = this.local(e)
    this.pointers.set(e.pointerId, { ...p, type: e.pointerType })
    try {
      this.overlay.setPointerCapture(e.pointerId)
    } catch {
      // alguns eventos (ex.: sintéticos) não permitem captura; o traço segue normalmente
    }

    // Dois dedos: pinça (cancela o que estava em andamento).
    const touches = [...this.pointers.entries()].filter(([, v]) => v.type === 'touch')
    if (touches.length === 2) {
      const [[idA, a], [idB, b]] = touches
      if (this.gesture?.kind === 'draw') this.gesture = null
      this.gesture = {
        kind: 'pinch',
        ids: [idA, idB],
        startDist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        startScale: this.camera.scale,
        startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        startCam: { ...this.camera },
      }
      this.overlayDirty = true
      return
    }
    if (this.gesture) return

    if (this.isNavigationPointer(e)) {
      this.gesture = { kind: 'pan', pointerId: e.pointerId, lastX: p.x, lastY: p.y }
      return
    }
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (this.readOnly) {
      this.gesture = { kind: 'pan', pointerId: e.pointerId, lastX: p.x, lastY: p.y }
      return
    }

    const w = this.toWorld(p.x, p.y)
    if (this.tool === 'pen' || this.tool === 'highlighter') {
      this.gesture = { kind: 'draw', pointerId: e.pointerId, points: [this.point(e, w, performance.now())], start: performance.now() }
    } else if (this.tool === 'eraser') {
      this.gesture = { kind: 'erase', pointerId: e.pointerId, hits: new Map() }
      this.eraseAt(w.x, w.y)
    } else if (this.tool === 'select') {
      const bounds = this.selectionBounds()
      if (bounds && rectContains(bounds, w.x, w.y)) {
        this.gesture = { kind: 'drag-selection', pointerId: e.pointerId, startX: w.x, startY: w.y, dx: 0, dy: 0 }
      } else {
        const img = [...this.images].reverse().find((i) => rectContains(i, w.x, w.y))
        if (img) {
          this.selection = { strokeIds: new Set(), imageIds: new Set([img.id]) }
          this.gesture = { kind: 'drag-selection', pointerId: e.pointerId, startX: w.x, startY: w.y, dx: 0, dy: 0 }
          this.emitState()
        } else {
          this.selection = { strokeIds: new Set(), imageIds: new Set() }
          this.gesture = { kind: 'lasso', pointerId: e.pointerId, points: [w] }
        }
      }
    }
    this.overlayDirty = true
    this.schedule()
  }

  private point(e: PointerEvent, w: { x: number; y: number }, now: number): StrokePoint {
    const pressure = e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 0.5
    return { x: w.x, y: w.y, pressure, time: now }
  }

  private onPointerMove = (e: PointerEvent): void => {
    const p = this.local(e)
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, { ...p, type: e.pointerType })
    const g = this.gesture
    if (!g) return

    if (g.kind === 'pinch') {
      const a = this.pointers.get(g.ids[0])
      const b = this.pointers.get(g.ids[1])
      if (!a || !b) return
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, g.startScale * (dist / g.startDist)))
      const wx = (g.startMid.x - g.startCam.x) / g.startCam.scale
      const wy = (g.startMid.y - g.startCam.y) / g.startCam.scale
      this.camera = { scale, x: mid.x - wx * scale, y: mid.y - wy * scale }
      this.clampCamera()
      this.invalidate()
      return
    }
    if ('pointerId' in g && g.pointerId !== e.pointerId) return

    if (g.kind === 'pan') {
      this.camera.x += p.x - g.lastX
      this.camera.y += p.y - g.lastY
      g.lastX = p.x
      g.lastY = p.y
      this.clampCamera()
      this.invalidate()
      return
    }

    // Eventos agrupados: mais pontos por quadro = traços mais suaves com o Pencil.
    const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : []
    const samples = events.length ? events : [e]
    const now = performance.now()
    for (const ev of samples) {
      const lp = this.local(ev)
      const w = this.toWorld(lp.x, lp.y)
      if (g.kind === 'draw') g.points.push(this.point(ev, w, now))
      else if (g.kind === 'erase') this.eraseAt(w.x, w.y)
      else if (g.kind === 'lasso') g.points.push(w)
      else if (g.kind === 'drag-selection') {
        g.dx = w.x - g.startX
        g.dy = w.y - g.startY
      }
    }
    if (g.kind === 'drag-selection') this.baseDirty = true
    this.overlayDirty = true
    this.schedule()
  }

  private onPointerUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId)
    const g = this.gesture
    if (!g) return
    if (g.kind === 'pinch') {
      if (!g.ids.includes(e.pointerId)) return
      this.gesture = null
      return
    }
    if (g.pointerId !== e.pointerId) return
    this.gesture = null

    if (g.kind === 'draw' && e.type !== 'pointercancel') {
      const points = g.points.map((pt) => ({ ...pt, time: pt.time - g.start }))
      const stroke = StrokeManager.finalize(
        crypto.randomUUID(),
        this.tool === 'highlighter' ? 'highlighter' : 'pen',
        this.color,
        this.tool === 'highlighter' ? this.width * 4 : this.width,
        points,
        this.strokes.nextSortOrder(),
      )
      if (stroke) this.commit({ type: 'add', strokes: [stroke] })
    } else if (g.kind === 'erase') {
      for (const id of g.hits.keys()) this.hidden.delete(id)
      if (g.hits.size) this.commit({ type: 'remove', strokes: [...g.hits.values()] })
    } else if (g.kind === 'lasso') {
      const ids = this.strokes.all().filter((s) => strokeInLasso(s, g.points)).map((s) => s.id)
      this.selection = { strokeIds: new Set(ids), imageIds: new Set() }
      this.emitState()
    } else if (g.kind === 'drag-selection') {
      const dx = Math.round(g.dx * 100) / 100
      const dy = Math.round(g.dy * 100) / 100
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        this.commit({ type: 'move', strokeIds: [...this.selection.strokeIds], imageIds: [...this.selection.imageIds], dx, dy })
      }
    }
    this.overlayDirty = true
    this.baseDirty = true
    this.schedule()
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault()
    const p = this.local(e)
    if (e.ctrlKey || e.metaKey) {
      this.zoomBy(Math.exp(-e.deltaY * 0.01), p.x, p.y)
    } else {
      this.camera.x -= e.deltaX
      this.camera.y -= e.deltaY
      this.clampCamera()
      this.invalidate()
    }
  }

  private eraseAt(x: number, y: number): void {
    const g = this.gesture
    if (g?.kind !== 'erase') return
    for (const s of this.strokes.hit(x, y, ERASER_RADIUS / this.camera.scale)) {
      if (!g.hits.has(s.id)) {
        g.hits.set(s.id, s)
        this.hidden.add(s.id)
        this.baseDirty = true
      }
    }
  }

  private selectionBounds(): Rect | null {
    const rects: Rect[] = []
    for (const id of this.selection.strokeIds) {
      const s = this.strokes.get(id)
      if (s) rects.push(strokeBounds(s.points, s.width + 6))
    }
    for (const id of this.selection.imageIds) {
      const img = this.images.find((i) => i.id === id)
      if (img) rects.push(img)
    }
    return unionRects(rects)
  }

  // ------------------------------------------------------------- render

  private makeCanvas(): HTMLCanvasElement {
    const c = document.createElement('canvas')
    c.style.position = 'absolute'
    c.style.inset = '0'
    c.style.width = '100%'
    c.style.height = '100%'
    return c
  }

  private resize(): void {
    const r = this.container.getBoundingClientRect()
    this.cssWidth = r.width
    this.cssHeight = r.height
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    for (const c of [this.base, this.overlay]) {
      c.width = Math.max(1, Math.round(r.width * dpr))
      c.height = Math.max(1, Math.round(r.height * dpr))
    }
    this.fitIfNeeded()
    this.invalidate()
  }

  private fitIfNeeded(): void {
    if (!this.fitted && this.cssWidth > 0) this.fitToWidth()
  }

  private invalidate(): void {
    this.baseDirty = true
    this.overlayDirty = true
    this.schedule()
  }

  private schedule(): void {
    if (this.frame) return
    this.frame = requestAnimationFrame(() => {
      this.frame = 0
      this.render()
    })
  }

  private render(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    const g = this.gesture
    if (this.baseDirty) {
      const ctx = this.base.getContext('2d')
      if (ctx) {
        renderScene(ctx, {
          page: this.page,
          strokes: this.strokes.all(),
          images: this.images,
          imageElements: this.imageElements,
          hiddenIds: this.hidden,
          camera: this.camera,
          cssWidth: this.cssWidth,
          cssHeight: this.cssHeight,
          dpr,
          paths: this.paths,
          text: this.text,
          dragging:
            g?.kind === 'drag-selection'
              ? { ids: new Set([...this.selection.strokeIds, ...this.selection.imageIds]), dx: g.dx, dy: g.dy }
              : undefined,
        })
      }
      this.baseDirty = false
    }
    if (this.overlayDirty) {
      const ctx = this.overlay.getContext('2d')
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, this.overlay.width, this.overlay.height)
        ctx.setTransform(dpr * this.camera.scale, 0, 0, dpr * this.camera.scale, dpr * this.camera.x, dpr * this.camera.y)
        if (g?.kind === 'draw') {
          const tool = this.tool === 'highlighter' ? 'highlighter' : 'pen'
          const width = tool === 'highlighter' ? this.width * 4 : this.width
          drawStroke(ctx, { id: 'live', tool, color: this.color, width, points: g.points, sortOrder: 0 }, strokeOutline(g.points, tool, width, true))
        }
        if (g?.kind === 'lasso' && g.points.length > 1) {
          ctx.setLineDash([6 / this.camera.scale, 4 / this.camera.scale])
          ctx.lineWidth = 1.5 / this.camera.scale
          ctx.strokeStyle = '#536B5B'
          ctx.beginPath()
          ctx.moveTo(g.points[0].x, g.points[0].y)
          for (const pt of g.points) ctx.lineTo(pt.x, pt.y)
          ctx.closePath()
          ctx.stroke()
          ctx.fillStyle = 'rgba(163,181,165,0.12)'
          ctx.fill()
        }
        const bounds = this.selectionBounds()
        if (bounds && g?.kind !== 'lasso') {
          const dx = g?.kind === 'drag-selection' ? g.dx : 0
          const dy = g?.kind === 'drag-selection' ? g.dy : 0
          ctx.setLineDash([6 / this.camera.scale, 4 / this.camera.scale])
          ctx.lineWidth = 1.5 / this.camera.scale
          ctx.strokeStyle = '#536B5B'
          ctx.strokeRect(bounds.x + dx, bounds.y + dy, bounds.w, bounds.h)
        }
      }
      this.overlayDirty = false
    }
  }

  private emitState(): void {
    this.callbacks.onStateChange?.({
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      selectionCount: this.selection.strokeIds.size + this.selection.imageIds.size,
      zoom: this.camera.scale,
      penDetected: this.penDetected,
      selectedImageId:
        this.selection.imageIds.size === 1 && this.selection.strokeIds.size === 0 ? [...this.selection.imageIds][0] : null,
    })
  }
}
