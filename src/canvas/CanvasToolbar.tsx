import { Crop, Eraser, Hand, Highlighter, ImagePlus, Lasso, Maximize, Minus, PenLine, Plus, Redo2, Trash2, Undo2 } from 'lucide-react'
import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import { HIGHLIGHT_COLORS, INK_COLORS, WIDTHS } from './palette'
import type { EditorTool, PageBackground } from './types'

const TOOLS: { value: EditorTool; label: string; icon: typeof PenLine }[] = [
  { value: 'pen', label: 'Caneta', icon: PenLine },
  { value: 'highlighter', label: 'Marca-texto', icon: Highlighter },
  { value: 'eraser', label: 'Borracha', icon: Eraser },
  { value: 'select', label: 'Seleção', icon: Lasso },
  { value: 'hand', label: 'Mover página', icon: Hand },
]

interface Props {
  tool: EditorTool
  color: string
  width: number
  background: PageBackground
  canUndo: boolean
  canRedo: boolean
  selectionCount: number
  /** Há exatamente uma imagem selecionada. */
  canEditImage: boolean
  onEditImage: () => void
  zoom: number
  penDetected: boolean
  fingerDraws: boolean
  readOnly: boolean
  onTool: (t: EditorTool) => void
  onColor: (c: string) => void
  onWidth: (w: number) => void
  onBackground: (b: PageBackground) => void
  onUndo: () => void
  onRedo: () => void
  onDeleteSelection: () => void
  onZoom: (factor: number) => void
  onFit: () => void
  onImage: (file: File) => void
  onFingerDraws: (v: boolean) => void
}

export function CanvasToolbar(p: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const colors = p.tool === 'highlighter' ? HIGHLIGHT_COLORS : INK_COLORS
  const drawing = p.tool === 'pen' || p.tool === 'highlighter'

  if (p.readOnly) {
    return (
      <div className="flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface p-1.5 shadow-soft">
        <span className="px-2 text-sm text-fg-muted">Somente leitura</span>
        <ZoomControls {...p} />
      </div>
    )
  }

  return (
    <div
      role="toolbar"
      aria-label="Ferramentas de escrita"
      className="flex shrink-0 flex-nowrap items-center gap-1 overflow-x-auto overscroll-x-contain rounded-lg border border-border bg-surface p-1.5 shadow-soft [scrollbar-width:none] md:flex-wrap md:overflow-visible"
    >
      <div className="flex shrink-0 gap-0.5" role="radiogroup" aria-label="Ferramenta">
        {TOOLS.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={p.tool === value}
            aria-label={label}
            title={label}
            onClick={() => p.onTool(value)}
            className={cn('grid size-11 place-items-center rounded-md text-fg-muted hover:bg-surface-secondary', p.tool === value && 'bg-primary-soft/35 text-fg')}
          >
            <Icon className="size-5" aria-hidden />
          </button>
        ))}
      </div>

      {drawing && (
        <>
          <span className="mx-1 h-8 w-px bg-border" aria-hidden />
          <div className="flex shrink-0 gap-1" role="radiogroup" aria-label="Cor">
            {colors.map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={p.color === c}
                aria-label={`Cor ${c}`}
                onClick={() => p.onColor(c)}
                className={cn('size-8 rounded-full ring-offset-2 ring-offset-surface', p.color === c && 'ring-2 ring-fg')}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
          <div className="flex shrink-0 gap-0.5" role="radiogroup" aria-label="Espessura">
            {WIDTHS.map((w) => (
              <button
                key={w.value}
                type="button"
                role="radio"
                aria-checked={p.width === w.value}
                aria-label={`Espessura ${w.label.toLowerCase()}`}
                title={w.label}
                onClick={() => p.onWidth(w.value)}
                className={cn('grid size-10 place-items-center rounded-md hover:bg-surface-secondary', p.width === w.value && 'bg-primary-soft/35')}
              >
                <span className="rounded-full bg-fg" style={{ width: w.value * 3 + 2, height: w.value * 3 + 2 }} />
              </button>
            ))}
          </div>
        </>
      )}

      {p.canEditImage && (
        <Button variant="ghost" size="sm" onClick={p.onEditImage}>
          <Crop /> Ajustar imagem
        </Button>
      )}
      {p.selectionCount > 0 && (
        <Button variant="ghost" size="sm" onClick={p.onDeleteSelection}>
          <Trash2 /> {p.canEditImage ? 'Excluir imagem' : 'Apagar seleção'}
        </Button>
      )}

      <span className="mx-1 h-8 w-px bg-border" aria-hidden />
      <Button variant="ghost" size="icon" aria-label="Desfazer" title="Desfazer (⌘Z)" disabled={!p.canUndo} onClick={p.onUndo}>
        <Undo2 />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Refazer" title="Refazer (⇧⌘Z)" disabled={!p.canRedo} onClick={p.onRedo}>
        <Redo2 />
      </Button>
      <Button variant="ghost" size="icon" aria-label="Inserir imagem" title="Inserir imagem" onClick={() => fileRef.current?.click()}>
        <ImagePlus />
      </Button>
      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        aria-label="Arquivo de imagem"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) p.onImage(f)
          e.target.value = ''
        }}
      />
      <NativeSelect aria-label="Fundo da página" className="h-10 w-36 shrink-0 text-sm" value={p.background} onChange={(e) => p.onBackground(e.target.value as PageBackground)}>
        <option value="lined">Pautada</option>
        <option value="grid">Quadriculada</option>
        <option value="dotted">Pontilhada</option>
        <option value="blank">Em branco</option>
      </NativeSelect>
      <ZoomControls {...p} />
      {/* Some quando o Pencil é detectado, mas mantém o espaço: a página não pode "pular" enquanto se escreve. */}
      <label
        className={cn('ml-1 flex shrink-0 items-center gap-2 whitespace-nowrap text-xs text-fg-muted', p.penDetected && 'invisible')}
        aria-hidden={p.penDetected || undefined}
      >
        <Switch checked={p.fingerDraws} onCheckedChange={p.onFingerDraws} aria-label="Desenhar com o dedo" disabled={p.penDetected} />
        Desenhar com o dedo
      </label>
    </div>
  )
}

function ZoomControls({ zoom, onZoom, onFit }: Pick<Props, 'zoom' | 'onZoom' | 'onFit'>) {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-0.5">
      <Button variant="ghost" size="icon-sm" aria-label="Diminuir zoom" onClick={() => onZoom(1 / 1.25)}>
        <Minus />
      </Button>
      <span className="w-12 text-center text-xs tabular-nums text-fg-muted">{Math.round(zoom * 100)}%</span>
      <Button variant="ghost" size="icon-sm" aria-label="Aumentar zoom" onClick={() => onZoom(1.25)}>
        <Plus />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label="Ajustar à largura" onClick={onFit}>
        <Maximize />
      </Button>
    </div>
  )
}
