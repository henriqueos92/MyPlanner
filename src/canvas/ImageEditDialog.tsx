import { RotateCcw, RotateCw, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import type { NotebookItemRow } from '@/infrastructure/supabase/database.types'
import { cn } from '@/lib/utils'
import { drawCanvasImage } from './CanvasRenderer'
import { dragCrop, fitImageBox, type CropHandle, type ImageCrop, type ImageEdit } from './imageEdit'

interface Props {
  item: NotebookItemRow
  src: string | null
  page: { width: number; height: number }
  onCancel: () => void
  onSave: (edit: ImageEdit) => void
}

const PREVIEW = 320
type Handle = CropHandle

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))

const HANDLE_LABEL: Record<Handle, string> = {
  move: 'Mover recorte',
  nw: 'Canto superior esquerdo do recorte',
  ne: 'Canto superior direito do recorte',
  sw: 'Canto inferior esquerdo do recorte',
  se: 'Canto inferior direito do recorte',
}

/** Ajuste de uma imagem do caderno: recortar, girar e redimensionar. O arquivo original não muda. */
export function ImageEditDialog({ item, src, page, onCancel, onSave }: Props) {
  const [natural, setNatural] = useState<{ w: number; h: number; el: HTMLImageElement } | null>(null)
  const [crop, setCrop] = useState<ImageCrop>({ x: item.crop_x ?? 0, y: item.crop_y ?? 0, w: item.crop_w ?? 1, h: item.crop_h ?? 1 })
  const [rotation, setRotation] = useState(item.rotation ?? 0)
  const [width, setWidth] = useState(Math.round(item.w))
  const resultRef = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ handle: Handle; startX: number; startY: number; crop: ImageCrop } | null>(null)

  useEffect(() => {
    if (!src) return
    const el = new Image()
    el.onload = () => setNatural({ w: el.naturalWidth, h: el.naturalHeight, el })
    el.src = src
  }, [src])

  const box = natural ? fitImageBox({ naturalW: natural.w, naturalH: natural.h, crop, rotation, width, page, center: { x: item.x + item.w / 2, y: item.y + item.h / 2 } }) : null

  // Prévia do resultado (recortado e girado).
  useEffect(() => {
    const c = resultRef.current
    if (!c || !natural || !box) return
    const scale = Math.min(140 / box.w, 140 / box.h)
    const w = Math.max(1, Math.round(box.w * scale))
    const h = Math.max(1, Math.round(box.h * scale))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    c.width = w * dpr
    c.height = h * dpr
    c.style.width = `${w}px`
    c.style.height = `${h}px`
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)
    drawCanvasImage(ctx, natural.el, { id: item.id, src, x: 0, y: 0, w, h, rotation, crop })
  }, [natural, box?.w, box?.h, crop, rotation, item.id, src]) // eslint-disable-line react-hooks/exhaustive-deps

  const fit = natural ? Math.min(PREVIEW / natural.w, PREVIEW / natural.h) : 1
  const viewW = natural ? natural.w * fit : PREVIEW
  const viewH = natural ? natural.h * fit : PREVIEW * 0.75

  function onPointerDown(handle: Handle, e: ReactPointerEvent) {
    e.preventDefault()
    e.stopPropagation()
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    drag.current = { handle, startX: e.clientX, startY: e.clientY, crop }
  }
  function onPointerMove(e: ReactPointerEvent) {
    const d = drag.current
    if (!d) return
    setCrop(dragCrop(d.crop, d.handle, (e.clientX - d.startX) / viewW, (e.clientY - d.startY) / viewH))
  }
  function onPointerUp() {
    drag.current = null
  }
  function onKey(handle: Handle, e: ReactKeyboardEvent) {
    const step = e.shiftKey ? 0.05 : 0.01
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
    if (!dx && !dy) return
    e.preventDefault()
    setCrop((c) => dragCrop(c, handle, dx, dy))
  }

  const maxWidth = Math.round(page.width)
  const minWidth = 40

  return (
    <Dialog open onOpenChange={(o) => !o && onCancel()}>
      <DialogContent title="Ajustar imagem" description="Arraste os cantos para recortar. O arquivo original fica guardado: dá para desfazer o recorte depois." className="max-w-xl">
        <div className="flex flex-col gap-4">
          <div className="grid place-items-center rounded-lg bg-surface-secondary p-3">
            {src ? (
              <div className="relative touch-none select-none" style={{ width: viewW, height: viewH }} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
                <img src={src} alt="" draggable={false} className="pointer-events-none size-full" />
                {/* Escurece o que fica fora do recorte. */}
                <div
                  role="button"
                  tabIndex={0}
                  aria-label={HANDLE_LABEL.move}
                  className="absolute cursor-move border-2 border-white outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  style={{
                    left: crop.x * viewW,
                    top: crop.y * viewH,
                    width: crop.w * viewW,
                    height: crop.h * viewH,
                    boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)',
                  }}
                  onPointerDown={(e) => onPointerDown('move', e)}
                  onKeyDown={(e) => onKey('move', e)}
                >
                  {(['nw', 'ne', 'sw', 'se'] as const).map((h) => (
                    <span
                      key={h}
                      role="button"
                      tabIndex={0}
                      aria-label={HANDLE_LABEL[h]}
                      onPointerDown={(e) => onPointerDown(h, e)}
                      onKeyDown={(e) => {
                        e.stopPropagation()
                        onKey(h, e)
                      }}
                      className={cn(
                        'absolute grid size-11 place-items-center outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        h === 'nw' && '-top-5.5 -left-5.5 cursor-nwse-resize',
                        h === 'ne' && '-top-5.5 -right-5.5 cursor-nesw-resize',
                        h === 'sw' && '-bottom-5.5 -left-5.5 cursor-nesw-resize',
                        h === 'se' && '-right-5.5 -bottom-5.5 cursor-nwse-resize',
                      )}
                    >
                      <span className="size-4 rounded-full border-2 border-primary bg-white shadow" />
                    </span>
                  ))}
                </div>
              </div>
            ) : (
              <p className="py-10 text-sm text-fg-muted">Carregando a imagem…</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setRotation((r) => (r + 270) % 360)}>
              <RotateCcw /> Girar à esquerda
            </Button>
            <Button variant="outline" onClick={() => setRotation((r) => (r + 90) % 360)}>
              <RotateCw /> Girar à direita
            </Button>
            <Button variant="ghost" onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })} disabled={crop.x === 0 && crop.y === 0 && crop.w === 1 && crop.h === 1}>
              <Undo2 /> Desfazer recorte
            </Button>
          </div>

          <div className="flex items-center gap-4">
            <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
              <span className="flex justify-between">
                <span className="font-medium">Tamanho</span>
                <span className="text-fg-muted tabular-nums">{Math.round((width / page.width) * 100)}% da largura</span>
              </span>
              <input
                type="range"
                aria-label="Largura da imagem"
                min={minWidth}
                max={maxWidth}
                step={1}
                value={clamp(width, minWidth, maxWidth)}
                onChange={(e) => setWidth(Number(e.target.value))}
                className="h-11 w-full accent-[var(--primary)]"
              />
            </label>
            <figure className="flex shrink-0 flex-col items-center gap-1">
              <canvas ref={resultRef} aria-label="Prévia da imagem ajustada" className="rounded border border-border bg-white" />
              <figcaption className="text-xs text-fg-muted">Resultado{rotation ? ` · ${rotation}°` : ''}</figcaption>
            </figure>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={onCancel}>
              Cancelar
            </Button>
            <Button disabled={!box} onClick={() => box && onSave({ ...box, rotation, crop })}>
              Aplicar
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}
