import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, Copy, FilePlus2, MoreVertical, Pencil, PenLine, Trash2, Type } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { CanvasEditor } from '@/canvas/CanvasEditor'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input, Textarea } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { EmptyState, FullPageSpinner } from '@/components/ui/states'
import { useCategories } from '@/hooks/usePlannerData'
import type { NotebookPageRow } from '@/infrastructure/supabase/database.types'
import { notebookService } from '@/services/notebooks/notebookService'
import { permissions } from '@/services/workspace/permissions'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { cn, errorMessage } from '@/lib/utils'
import { useMediaUrls, useNotebookPages, useNotebooks, usePageItems, usePageStrokes } from './hooks'
import { NotebookFormDialog } from './NotebookFormDialog'

type Mode = 'write' | 'text'

/** Texto digitado da página com salvamento automático (debounce). */
function PageText({ page, readOnly }: { page: NotebookPageRow; readOnly: boolean }) {
  const [title, setTitle] = useState(page.title)
  const [body, setBody] = useState(page.body)
  const timer = useRef<number | undefined>(undefined)
  const pending = useRef<{ title?: string; body?: string }>({})

  const flush = () => {
    window.clearTimeout(timer.current)
    const patch = pending.current
    pending.current = {}
    if (Object.keys(patch).length) void notebookService.updatePage(page.id, patch).catch((e) => toast.error(errorMessage(e)))
  }
  const queue = (patch: { title?: string; body?: string }) => {
    pending.current = { ...pending.current, ...patch }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, 600)
  }
  // Salva ao trocar de página/sair.
  useEffect(() => () => flush(), []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 rounded-lg border border-border bg-surface p-4 md:p-6">
      <Input
        aria-label="Título da página"
        placeholder="Título da página"
        value={title}
        readOnly={readOnly}
        maxLength={200}
        onChange={(e) => {
          setTitle(e.target.value)
          queue({ title: e.target.value })
        }}
        className="h-12 border-0 px-0 text-xl font-semibold focus-visible:ring-0"
      />
      <Textarea
        aria-label="Anotações da página"
        placeholder={readOnly ? '' : 'Digite suas anotações…'}
        value={body}
        readOnly={readOnly}
        onChange={(e) => {
          setBody(e.target.value)
          queue({ body: e.target.value })
        }}
        className="min-h-0 flex-1 resize-none border-0 px-0 text-base leading-relaxed focus-visible:ring-0"
      />
    </div>
  )
}

export function NotebookPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const workspace = useActiveWorkspace()
  const notebooks = useNotebooks(workspace?.id)
  const notebook = notebooks.find((n) => n.id === id)
  const pages = useNotebookPages(id)
  const categories = useCategories(workspace?.id)
  const [mode, setMode] = useState<Mode>('write')
  const [editing, setEditing] = useState(false)
  const [confirm, setConfirm] = useState<{ kind: 'page'; page: NotebookPageRow } | { kind: 'notebook' } | null>(null)
  const [pagesOpen, setPagesOpen] = useState(false)

  const pageId = params.get('pagina')
  const current = useMemo(() => pages?.find((p) => p.id === pageId) ?? pages?.[0], [pages, pageId])
  const strokes = usePageStrokes(current?.id)
  const items = usePageItems(current?.id)
  const mediaUrls = useMediaUrls(items)
  const canEdit = workspace ? permissions.canEditContent(workspace.role) : false

  if (!workspace) return null
  if (!notebook) {
    return notebooks.length === 0 && pages === undefined ? (
      <FullPageSpinner />
    ) : (
      <EmptyState
        icon={BookOpen}
        title="Caderno não encontrado"
        description="Ele pode ter sido excluído ou pertencer a outro workspace."
        action={
          <Button asChild variant="outline">
            <Link to="/cadernos">Ver cadernos</Link>
          </Button>
        }
      />
    )
  }

  const goToPage = (pid: string) => {
    setParams({ pagina: pid }, { replace: true })
    setPagesOpen(false)
  }
  const index = current && pages ? pages.findIndex((p) => p.id === current.id) : -1

  async function addPage() {
    if (!pages || !workspace) return
    const last = pages[pages.length - 1]
    const page = await notebookService.createPage(workspace.id, notebook!.id, { background: current?.background ?? 'lined' }, (last?.sort_order ?? 0) + 1)
    goToPage(page.id)
  }

  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)))

  const pageList = (
    <nav aria-label="Páginas" className="flex flex-col gap-1">
      {(pages ?? []).map((p, i) => (
        <div key={p.id} className={cn('group flex items-center gap-1 rounded-md pr-1', p.id === current?.id ? 'bg-primary-soft/30' : 'hover:bg-surface-secondary')}>
          <button type="button" onClick={() => goToPage(p.id)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 px-2 text-left text-sm" aria-current={p.id === current?.id ? 'page' : undefined}>
            <span className="w-6 shrink-0 text-xs tabular-nums text-fg-muted">{i + 1}</span>
            <span className="truncate">{p.title || `Página ${i + 1}`}</span>
          </button>
          {canEdit && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Opções da página ${i + 1}`}>
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem disabled={i === 0} onSelect={() => run(notebookService.movePage(pages!, p.id, -1))}>
                  <ArrowUp /> Mover para cima
                </DropdownMenuItem>
                <DropdownMenuItem disabled={i === pages!.length - 1} onSelect={() => run(notebookService.movePage(pages!, p.id, 1))}>
                  <ArrowDown /> Mover para baixo
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    run(
                      notebookService.duplicatePage(p, pages!).then((copy) => {
                        goToPage(copy.id)
                        toast.success('Página duplicada.')
                      }),
                    )
                  }
                >
                  <Copy /> Duplicar
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem disabled={pages!.length <= 1} onSelect={() => setConfirm({ kind: 'page', page: p })}>
                  <Trash2 /> Excluir página
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      ))}
      {canEdit && (
        <Button variant="ghost" className="mt-1 justify-start" onClick={() => void addPage()}>
          <FilePlus2 /> Nova página
        </Button>
      )}
    </nav>
  )

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-[520px] flex-col gap-3 md:h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-7.5rem)]">
      <header className="flex flex-wrap items-center gap-2">
        <Button asChild variant="ghost" size="icon" aria-label="Voltar para cadernos">
          <Link to="/cadernos">
            <ArrowLeft />
          </Link>
        </Button>
        <span className="h-6 w-1.5 rounded-full" style={{ backgroundColor: notebook.color }} aria-hidden />
        <h1 className="mr-auto min-w-0 truncate text-lg font-semibold tracking-tight md:text-xl">{notebook.title}</h1>
        <Button variant="outline" className="lg:hidden" onClick={() => setPagesOpen((o) => !o)} aria-expanded={pagesOpen}>
          Página {index + 1} de {pages?.length ?? 0}
        </Button>
        <Segmented
          label="Modo da página"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'write', label: 'Escrita' },
            { value: 'text', label: 'Texto' },
          ]}
        />
        {canEdit && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Opções do caderno">
                <MoreVertical />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setEditing(true)}>
                <Pencil /> Renomear e editar
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setConfirm({ kind: 'notebook' })}>
                <Trash2 /> Excluir caderno
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </header>

      <div className="flex min-h-0 flex-1 gap-3">
        <aside className={cn('w-56 shrink-0 overflow-y-auto rounded-lg border border-border bg-surface p-2', pagesOpen ? 'block' : 'hidden lg:block')}>
          {pageList}
        </aside>
        {current ? (
          <section className={cn('flex min-h-0 min-w-0 flex-1 flex-col', pagesOpen && 'hidden lg:flex')} aria-label={`Página ${index + 1}`}>
            {mode === 'write' ? (
              <CanvasEditor key={current.id} page={current} strokes={strokes} items={items} mediaUrls={mediaUrls} readOnly={!canEdit} />
            ) : (
              <PageText key={current.id} page={current} readOnly={!canEdit} />
            )}
            <p className="mt-2 flex items-center gap-1.5 text-xs text-fg-muted">
              {mode === 'write' ? <PenLine className="size-3.5" aria-hidden /> : <Type className="size-3.5" aria-hidden />}
              {mode === 'write'
                ? 'Apple Pencil escreve; com a caneta detectada, os dedos apenas movem e ampliam a página.'
                : 'As anotações digitadas são salvas automaticamente e entram na busca.'}
            </p>
          </section>
        ) : (
          <FullPageSpinner />
        )}
      </div>

      {editing && (
        <NotebookFormDialog
          open
          onOpenChange={(o) => !o && setEditing(false)}
          notebook={notebook}
          categories={categories}
          onSubmit={async (v) => {
            await notebookService.updateNotebook(notebook.id, { title: v.title.trim(), color: v.color, description: v.description, category_id: v.categoryId })
            toast.success('Caderno atualizado.')
          }}
        />
      )}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={confirm?.kind === 'notebook' ? `Excluir “${notebook.title}”?` : 'Excluir página?'}
        description={
          confirm?.kind === 'notebook'
            ? 'Todas as páginas, escritas e imagens do caderno serão excluídas em todos os dispositivos.'
            : 'A página, com a escrita e as imagens, será excluída em todos os dispositivos.'
        }
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          if (confirm?.kind === 'notebook') {
            await notebookService.deleteNotebook(notebook.id)
            navigate('/cadernos', { replace: true })
          } else if (confirm?.kind === 'page') {
            const next = pages?.find((p) => p.id !== confirm.page.id)
            await notebookService.deletePage(confirm.page.id)
            if (next) goToPage(next.id)
          }
          toast.success('Excluído.')
        }}
      />
    </div>
  )
}
