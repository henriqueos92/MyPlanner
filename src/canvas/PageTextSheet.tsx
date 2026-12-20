import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { NotebookItemRow, NotebookPageRow, NotebookStrokeRow } from '@/infrastructure/supabase/database.types'
import { notebookService, strokeFromRow } from '@/services/notebooks/notebookService'
import { cn, errorMessage } from '@/lib/utils'
import { PathCache, renderScene } from './CanvasRenderer'
import { canvasImageFromItem } from './imageEdit'
import { LINE_SPACING, PAGE_TEXT_FONTS, TEXT_INK, cssFont, fontDef, textBox, type PageTextFont } from './pageText'

interface Props {
  page: NotebookPageRow
  strokes: NotebookStrokeRow[]
  items: NotebookItemRow[]
  mediaUrls: Map<string, string>
  readOnly: boolean
}

/**
 * Modo "Texto": a própria folha (pautas, tinta e imagens) com o texto digitado por cima,
 * uma linha por pauta. Tudo é posicionado em coordenadas lógicas da página e a folha
 * inteira é escalada para caber na largura da tela.
 */
export function PageTextSheet({ page, strokes, items, mediaUrls, readOnly }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [scale, setScale] = useState(0.7)
  const [body, setBody] = useState(page.body)
  const [font, setFont] = useState<PageTextFont>(page.text_font ?? 'hand')
  const timer = useRef<number | undefined>(undefined)
  const pendingBody = useRef<string | null>(null)
  const [title, setTitle] = useState(page.title)
  const titleTimer = useRef<number | undefined>(undefined)
  const pendingTitle = useRef<string | null>(null)
  // Título renomeado em outro lugar (menu da página, outro aparelho) atualiza o campo.
  const [seenTitle, setSeenTitle] = useState(page.title)
  if (page.title !== seenTitle) {
    setSeenTitle(page.title)
    if (pendingTitle.current === null) setTitle(page.title)
  }

  // Ajusta a folha à largura disponível (no máximo 100%).
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el) return
    const fit = () => setScale(Math.min(1, Math.max(0.3, (el.clientWidth - 24) / page.width)))
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [page.width])

  // Desenho de fundo: pautas, imagens e tinta (sem o texto, que é o próprio textarea).
  const canvasStrokes = useMemo(() => strokes.map(strokeFromRow), [strokes])
  const [imagesReady, setImagesReady] = useState(0)
  const imageElements = useMemo(() => {
    const map = new Map<string, HTMLImageElement>()
    for (const item of items) {
      const src = mediaUrls.get(item.id)
      if (!src) continue
      const el = new Image()
      el.onload = () => setImagesReady((n) => n + 1)
      el.src = src
      map.set(item.id, el)
    }
    return map
  }, [items, mediaUrls])

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3) * scale
    el.width = Math.round(page.width * dpr)
    el.height = Math.round(page.height * dpr)
    renderScene(ctx, {
      page: { width: page.width, height: page.height, background: page.background },
      strokes: canvasStrokes,
      images: items.map((i) => canvasImageFromItem(i, mediaUrls.get(i.id) ?? null)),
      imageElements,
      hiddenIds: new Set(),
      camera: { scale: 1, x: 0, y: 0 },
      cssWidth: page.width,
      cssHeight: page.height,
      dpr,
      paths: new PathCache(),
    })
  }, [page.width, page.height, page.background, canvasStrokes, items, mediaUrls, imageElements, imagesReady, scale])

  // Salvamento automático do texto (debounce) e ao sair da página.
  const flush = () => {
    window.clearTimeout(timer.current)
    window.clearTimeout(titleTimer.current)
    const patch: { body?: string; title?: string } = {}
    if (pendingBody.current !== null) patch.body = pendingBody.current
    if (pendingTitle.current !== null) patch.title = pendingTitle.current
    pendingBody.current = null
    pendingTitle.current = null
    if (Object.keys(patch).length) void notebookService.updatePage(page.id, patch).catch((e) => toast.error(errorMessage(e)))
  }
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  const changeFont = (value: PageTextFont) => {
    setFont(value)
    void notebookService.updatePage(page.id, { text_font: value }).catch((e) => toast.error(errorMessage(e)))
  }

  const def = fontDef(font)
  const box = textBox(page)

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface p-1.5">
        <input
          aria-label="Título da página"
          placeholder="Título da página"
          value={title}
          readOnly={readOnly}
          maxLength={200}
          onChange={(e) => {
            setTitle(e.target.value)
            pendingTitle.current = e.target.value
            window.clearTimeout(titleTimer.current)
            titleTimer.current = window.setTimeout(flush, 600)
          }}
          onBlur={flush}
          className="h-10 min-w-40 flex-1 rounded-md bg-transparent px-2 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <span id="page-font-label" className="px-2 text-sm font-medium text-fg-muted">
          Fonte
        </span>
        <div role="radiogroup" aria-labelledby="page-font-label" className="flex flex-wrap gap-1">
          {PAGE_TEXT_FONTS.map((f) => (
            <button
              key={f.value}
              type="button"
              role="radio"
              aria-checked={font === f.value}
              disabled={readOnly}
              onClick={() => changeFont(f.value)}
              className={cn(
                'min-h-10 rounded-md px-3 text-fg-muted transition-colors hover:bg-surface-secondary disabled:opacity-60',
                font === f.value && 'bg-primary-soft/40 text-fg',
              )}
              style={{ fontFamily: f.family, fontSize: Math.min(22, f.size * 0.8) }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={scroller} className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-surface-secondary p-3">
        <div className="mx-auto" style={{ width: page.width * scale, height: page.height * scale }}>
          <div
            className="relative origin-top-left shadow-soft"
            style={{ width: page.width, height: page.height, transform: `scale(${scale})` }}
          >
            <canvas ref={canvas} aria-hidden className="absolute inset-0" style={{ width: page.width, height: page.height }} />
            <textarea
              aria-label="Texto da página"
              placeholder={readOnly ? '' : 'Toque aqui e digite…'}
              value={body}
              readOnly={readOnly}
              spellCheck
              onChange={(e) => {
                setBody(e.target.value)
                pendingBody.current = e.target.value
                window.clearTimeout(timer.current)
                timer.current = window.setTimeout(flush, 600)
              }}
              onBlur={flush}
              className="absolute resize-none overflow-hidden border-0 bg-transparent p-0 outline-none placeholder:text-[#9a948c] focus-visible:ring-0"
              style={{
                left: box.left,
                top: box.top,
                width: box.width,
                height: box.height,
                font: cssFont(def),
                lineHeight: `${LINE_SPACING}px`,
                color: TEXT_INK,
                caretColor: TEXT_INK,
                whiteSpace: 'pre-wrap',
                overflowWrap: 'break-word',
                letterSpacing: 'normal',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
