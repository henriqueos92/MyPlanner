import { BookOpen, FileText, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { EmptyState } from '@/components/ui/states'
import { useCategories } from '@/hooks/usePlannerData'
import { notebookService } from '@/services/notebooks/notebookService'
import { permissions } from '@/services/workspace/permissions'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { readableTextOn } from '@/lib/color'
import { useNotebooks, useWorkspacePages } from './hooks'
import { NotebookFormDialog } from './NotebookFormDialog'

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })

function excerpt(text: string, q: string): string {
  const i = text.toLocaleLowerCase('pt-BR').indexOf(q)
  if (i < 0) return text.slice(0, 120)
  return (i > 40 ? '…' : '') + text.slice(Math.max(0, i - 40), i + 80).trim() + '…'
}

export function NotebooksPage() {
  const workspace = useActiveWorkspace()
  const navigate = useNavigate()
  const notebooks = useNotebooks(workspace?.id)
  const pages = useWorkspacePages(workspace?.id)
  const categories = useCategories(workspace?.id)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const canEdit = workspace ? permissions.canEditContent(workspace.role) : false

  const pageCount = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of pages) m.set(p.notebook_id, (m.get(p.notebook_id) ?? 0) + 1)
    return m
  }, [pages])

  const q = search.trim().toLocaleLowerCase('pt-BR')
  const results = useMemo(() => {
    if (!q) return []
    const byId = new Map(notebooks.map((n) => [n.id, n]))
    return pages
      .filter((p) => byId.has(p.notebook_id) && `${p.title}\n${p.body}`.toLocaleLowerCase('pt-BR').includes(q))
      .slice(0, 50)
      .map((p) => ({ page: p, notebook: byId.get(p.notebook_id)! }))
  }, [q, pages, notebooks])
  const matchingNotebooks = q ? notebooks.filter((n) => n.title.toLocaleLowerCase('pt-BR').includes(q)) : notebooks

  if (!workspace) return null

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Cadernos"
        description={workspace.name}
        actions={
          canEdit && (
            <Button onClick={() => setCreating(true)}>
              <Plus /> Novo caderno
            </Button>
          )
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
        <Input type="search" placeholder="Buscar em cadernos e anotações" aria-label="Buscar anotações" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
      </div>

      {q && results.length > 0 && (
        <section aria-label="Anotações encontradas" className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-fg-muted">Anotações</h2>
          <Card>
            <ul className="divide-y divide-border">
              {results.map(({ page, notebook }) => (
                <li key={page.id}>
                  <Link to={`/cadernos/${notebook.id}?pagina=${page.id}`} className="flex items-start gap-3 p-3 hover:bg-surface-secondary">
                    <FileText className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">
                        {notebook.title} · {page.title || 'Sem título'}
                      </span>
                      <span className="block truncate text-xs text-fg-muted">{excerpt(page.body, q)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      )}

      {matchingNotebooks.length === 0 ? (
        <Card>
          <EmptyState
            icon={BookOpen}
            title={q ? 'Nenhum caderno com esse nome' : 'Nenhum caderno ainda'}
            description={q ? 'Os resultados nas anotações aparecem acima.' : 'Crie um caderno para escrever à mão com o Apple Pencil ou digitar anotações.'}
            action={
              !q && canEdit ? (
                <Button onClick={() => setCreating(true)}>
                  <Plus /> Criar caderno
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {matchingNotebooks.map((n) => {
            const category = categories.find((c) => c.id === n.category_id)
            return (
              <li key={n.id}>
                <Link to={`/cadernos/${n.id}`} className="group flex flex-col gap-2" aria-label={`Abrir caderno ${n.title}`}>
                  <span
                    className="relative flex aspect-[3/4] flex-col justify-end overflow-hidden rounded-lg p-3 shadow-soft transition-transform group-hover:-translate-y-0.5"
                    style={{ backgroundColor: n.color, color: readableTextOn(n.color) }}
                  >
                    <span className="absolute inset-y-0 left-3 w-px bg-black/10" aria-hidden />
                    <span className="line-clamp-3 text-base font-semibold leading-tight">{n.title}</span>
                  </span>
                  <span className="flex flex-col px-0.5">
                    <span className="text-xs text-fg-muted">
                      {pageCount.get(n.id) ?? 0} {(pageCount.get(n.id) ?? 0) === 1 ? 'página' : 'páginas'} · {dateFmt.format(new Date(n.updated_at))}
                    </span>
                    {category && <span className="truncate text-xs text-fg-muted">{category.name}</span>}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}

      {creating && (
        <NotebookFormDialog
          open
          onOpenChange={(o) => !o && setCreating(false)}
          categories={categories}
          onSubmit={async (v) => {
            const nb = await notebookService.createNotebook(workspace.id, { title: v.title, color: v.color, description: v.description, categoryId: v.categoryId })
            toast.success('Caderno criado.')
            navigate(`/cadernos/${nb.id}`)
          }}
        />
      )}
    </div>
  )
}
