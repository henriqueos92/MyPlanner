import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { NotebookItemRow, NotebookPageRow, NotebookStrokeRow } from '@/infrastructure/supabase/database.types'
import { notebookService, strokeFromRow } from '@/services/notebooks/notebookService'
import { errorMessage } from '@/lib/utils'
import { CanvasEngine, type EngineState } from './CanvasEngine'
import { CanvasToolbar } from './CanvasToolbar'
import { ImageEditDialog } from './ImageEditDialog'
import { canvasImageFromItem } from './imageEdit'
import { HIGHLIGHT_COLORS, INK_COLORS } from './palette'
import type { EditorTool } from './types'

interface Props {
  page: NotebookPageRow
  strokes: NotebookStrokeRow[]
  items: NotebookItemRow[]
  mediaUrls: Map<string, string>
  readOnly: boolean
}

const PREFS_KEY = 'my-planner-canvas-prefs'

/** Editor de escrita manual: integra o motor (Pointer Events) com o banco local e a sincronização. */
export function CanvasEditor({ page, strokes, items, mediaUrls, readOnly }: Props) {
  const hostRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef<CanvasEngine | null>(null)
  const pageRef = useRef(page)
  useEffect(() => {
    pageRef.current = page
  }, [page])
  const [state, setState] = useState<EngineState>({ canUndo: false, canRedo: false, selectionCount: 0, zoom: 1, penDetected: false, selectedImageId: null })
  const [editingImageId, setEditingImageId] = useState<string | null>(null)
  const [prefs, setPrefs] = useState(() => {
    try {
      return { tool: 'pen' as EditorTool, color: INK_COLORS[0], width: 3, fingerDraws: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
    } catch {
      return { tool: 'pen' as EditorTool, color: INK_COLORS[0], width: 3, fingerDraws: false }
    }
  })

  // Cria o motor uma vez por página (histórico de desfazer é por página).
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const engine = new CanvasEngine(host, {
      onCommand: (cmd) => {
        const p = pageRef.current
        notebookService.applyCanvasCommand(p.workspace_id, p.id, cmd).catch((e) => toast.error(errorMessage(e)))
      },
      onStateChange: setState,
      onRemoveImages: (ids) => {
        for (const id of ids) notebookService.removeItem({ id }).catch((e) => toast.error(errorMessage(e)))
      },
    })
    engineRef.current = engine
    return () => {
      engine.destroy()
      engineRef.current = null
    }
  }, [page.id])

  useEffect(() => {
    engineRef.current?.setPage({ width: page.width, height: page.height, background: page.background })
  }, [page.id, page.width, page.height, page.background])

  useEffect(() => {
    engineRef.current?.setText({ body: page.body, font: page.text_font ?? 'hand' })
  }, [page.id, page.body, page.text_font])

  const canvasStrokes = useMemo(() => strokes.map(strokeFromRow), [strokes])
  useEffect(() => {
    engineRef.current?.setStrokes(canvasStrokes)
  }, [canvasStrokes, page.id])

  useEffect(() => {
    engineRef.current?.setImages(items.map((i) => canvasImageFromItem(i, mediaUrls.get(i.id) ?? null)))
  }, [items, mediaUrls, page.id])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine) return
    engine.readOnly = readOnly
    engine.setTool(readOnly ? 'hand' : prefs.tool)
    engine.color = prefs.color
    engine.width = prefs.width
    engine.fingerDraws = prefs.fingerDraws
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  }, [prefs, readOnly, page.id])

  // Atalhos de teclado (iPad com teclado, desktop).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select, [contenteditable]')) return
      const engine = engineRef.current
      if (!engine || readOnly) return
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) engine.redo()
        else engine.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        engine.redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && state.selectionCount > 0) {
        e.preventDefault()
        engine.deleteSelection()
      } else if (e.key === 'Escape') engine.clearSelection()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [readOnly, state.selectionCount])

  const setTool = (tool: EditorTool) =>
    setPrefs((p: typeof prefs) => ({
      ...p,
      tool,
      color:
        tool === 'highlighter' && !HIGHLIGHT_COLORS.includes(p.color)
          ? HIGHLIGHT_COLORS[0]
          : tool === 'pen' && !INK_COLORS.includes(p.color)
            ? INK_COLORS[0]
            : p.color,
    }))

  const editingItem = editingImageId ? items.find((i) => i.id === editingImageId && !i.deleted_at) : undefined

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <CanvasToolbar
        tool={readOnly ? 'hand' : prefs.tool}
        color={prefs.color}
        width={prefs.width}
        background={page.background}
        canUndo={state.canUndo}
        canRedo={state.canRedo}
        selectionCount={state.selectionCount}
        canEditImage={!!state.selectedImageId}
        onEditImage={() => setEditingImageId(state.selectedImageId)}
        zoom={state.zoom}
        penDetected={state.penDetected}
        fingerDraws={prefs.fingerDraws}
        readOnly={readOnly}
        onTool={setTool}
        onColor={(color) => setPrefs((p: typeof prefs) => ({ ...p, color }))}
        onWidth={(width) => setPrefs((p: typeof prefs) => ({ ...p, width }))}
        onBackground={(background) => void notebookService.updatePage(page.id, { background }).catch((e) => toast.error(errorMessage(e)))}
        onUndo={() => engineRef.current?.undo()}
        onRedo={() => engineRef.current?.redo()}
        onDeleteSelection={() => engineRef.current?.deleteSelection()}
        onZoom={(f) => engineRef.current?.zoomBy(f)}
        onFit={() => engineRef.current?.fitToWidth()}
        onFingerDraws={(fingerDraws) => setPrefs((p: typeof prefs) => ({ ...p, fingerDraws }))}
        onImage={(file) => {
          const center = engineRef.current?.visibleCenter() ?? { x: page.width / 2, y: 300 }
          notebookService
            .addImage(page, file, center)
            .then(() => toast.success('Imagem inserida.'))
            .catch((e) => toast.error(errorMessage(e)))
        }}
      />
      <div
        ref={hostRef}
        data-testid="canvas-host"
        role="application"
        aria-label="Área de escrita"
        className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-surface-secondary select-none"
        style={{ WebkitUserSelect: 'none', WebkitTouchCallout: 'none' }}
      />
      {editingItem && (
        <ImageEditDialog
          item={editingItem}
          src={mediaUrls.get(editingItem.id) ?? null}
          page={{ width: page.width, height: page.height }}
          onCancel={() => setEditingImageId(null)}
          onSave={(edit) => {
            setEditingImageId(null)
            notebookService
              .updateImage(editingItem.id, edit)
              .then(() => toast.success('Imagem ajustada.'))
              .catch((e) => toast.error(errorMessage(e)))
          }}
        />
      )}
    </div>
  )
}
