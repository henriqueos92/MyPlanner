import { CheckSquare, Plus, Search, Tags } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { EmptyState } from '@/components/ui/states'
import { useCategories, useEvents, useTasks } from '@/hooks/usePlannerData'
import { useWorkspaceMembers } from '@/hooks/useWorkspaceMembers'
import type { TaskRow } from '@/infrastructure/supabase/database.types'
import { usePendingIds } from '@/modules/calendar/hooks'
import { CategoryManagerDialog } from '@/modules/categories/CategoryManagerDialog'
import { DEFAULT_TASK_FILTER, filterTasks, sortTasks, type TaskFilter, type TaskSort } from '@/services/tasks/taskRules'
import { PRIORITY_LABEL, STATUS_LABEL, taskService } from '@/services/tasks/taskService'
import { permissions } from '@/services/workspace/permissions'
import { useAuthStore } from '@/stores/authStore'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { errorMessage } from '@/lib/utils'
import { TaskFormDialog } from './TaskFormDialog'
import { TaskItem } from './TaskItem'
import { useProjects } from '@/modules/planning/hooks'

export function TasksPage() {
  const workspace = useActiveWorkspace()
  const userId = useAuthStore((s) => s.user!.id)
  const tasks = useTasks(workspace?.id)
  const events = useEvents(workspace?.id)
  const categories = useCategories(workspace?.id)
  const members = useWorkspaceMembers(workspace?.id)
  const projects = useProjects(workspace?.id)
  const pendingIds = usePendingIds()
  const [params, setParams] = useSearchParams()

  // ?projeto=<id> abre a lista já filtrada (vindo da tela de projetos).
  const [filter, setFilter] = useState<TaskFilter>(() => ({ ...DEFAULT_TASK_FILTER, projectId: params.get('projeto') ?? 'all' }))
  const focusedProject = filter.projectId !== 'all' && filter.projectId !== 'none' ? filter.projectId : null
  const [sort, setSort] = useState<TaskSort>('due')
  const [quickTitle, setQuickTitle] = useState('')
  const [formOpen, setFormOpen] = useState(params.get('nova') === '1')
  const [editing, setEditing] = useState<TaskRow | null>(null)
  const [toDelete, setToDelete] = useState<TaskRow | null>(null)
  const [categoriesOpen, setCategoriesOpen] = useState(false)

  const openId = params.get('abrir')
  const openFromLink = openId ? tasks.find((t) => t.id === openId) : undefined
  if (openFromLink && editing?.id !== openFromLink.id && !formOpen) {
    setEditing(openFromLink)
    setFormOpen(true)
  }

  const canEdit = workspace ? permissions.canEditContent(workspace.role) : false
  const categoryMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const memberMap = useMemo(() => new Map(members.map((m) => [m.userId, m.fullName])), [members])
  const projectMap = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const visible = useMemo(() => sortTasks(filterTasks(tasks, filter, userId), sort), [tasks, filter, sort, userId])

  if (!workspace) return null

  const setF = (patch: Partial<TaskFilter>) => setFilter((f) => ({ ...f, ...patch }))
  const filtersActive = JSON.stringify(filter) !== JSON.stringify(DEFAULT_TASK_FILTER)

  function closeForm(open: boolean) {
    setFormOpen(open)
    if (!open) {
      setEditing(null)
      if (params.has('abrir') || params.has('nova')) setParams({}, { replace: true })
    }
  }

  async function quickAdd(e: React.FormEvent) {
    e.preventDefault()
    const title = quickTitle.trim()
    if (!title) return
    try {
      await taskService.create(workspace!.id, {
        title,
        description: '',
        status: 'todo',
        priority: 'medium',
        startDate: null,
        dueDate: null,
        dueTime: null,
        categoryId: null,
        assigneeId: null,
        eventId: null,
        projectId: focusedProject,
      })
      setQuickTitle('')
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Tarefas"
        description={workspace.name}
        actions={
          <>
            <Button variant="outline" onClick={() => setCategoriesOpen(true)} aria-label="Categorias">
              <Tags /> <span className="hidden sm:inline">Categorias</span>
            </Button>
            {canEdit && (
              <Button onClick={() => setFormOpen(true)}>
                <Plus /> Nova tarefa
              </Button>
            )}
          </>
        }
      />

      {canEdit && (
        <form onSubmit={quickAdd} className="flex gap-2">
          <Input
            placeholder="Adicionar tarefa rápida e pressionar Enter"
            aria-label="Título da nova tarefa"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            maxLength={200}
          />
          <Button type="submit" variant="secondary" disabled={!quickTitle.trim()}>
            Adicionar
          </Button>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
          <Input type="search" placeholder="Buscar tarefas" aria-label="Buscar tarefas" value={filter.search} onChange={(e) => setF({ search: e.target.value })} className="pl-9" />
        </div>
        <NativeSelect aria-label="Status" className="w-40" value={filter.status} onChange={(e) => setF({ status: e.target.value as TaskFilter['status'] })}>
          <option value="open">Abertas</option>
          <option value="all">Todas</option>
          {Object.entries(STATUS_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Prazo" className="w-40" value={filter.due} onChange={(e) => setF({ due: e.target.value as TaskFilter['due'] })}>
          <option value="all">Qualquer prazo</option>
          <option value="overdue">Atrasadas</option>
          <option value="today">Vencem hoje</option>
          <option value="week">Próximos 7 dias</option>
          <option value="none">Sem prazo</option>
        </NativeSelect>
        <NativeSelect aria-label="Prioridade" className="w-40" value={filter.priority} onChange={(e) => setF({ priority: e.target.value as TaskFilter['priority'] })}>
          <option value="all">Toda prioridade</option>
          {Object.entries(PRIORITY_LABEL).map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect aria-label="Categoria" className="w-40" value={filter.categoryId} onChange={(e) => setF({ categoryId: e.target.value })}>
          <option value="all">Toda categoria</option>
          {categories
            .filter((c) => c.kind !== 'event')
            .map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
        </NativeSelect>
        {workspace.type !== 'personal' && (
          <NativeSelect aria-label="Responsável" className="w-40" value={filter.assignee} onChange={(e) => setF({ assignee: e.target.value as TaskFilter['assignee'] })}>
            <option value="all">Todos</option>
            <option value="me">Atribuídas a mim</option>
            <option value="unassigned">Sem responsável</option>
          </NativeSelect>
        )}
        {projects.length > 0 && (
          <NativeSelect aria-label="Projeto" className="w-44" value={filter.projectId} onChange={(e) => setF({ projectId: e.target.value })}>
            <option value="all">Todo projeto</option>
            <option value="none">Sem projeto</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        )}
        <NativeSelect aria-label="Ordenar por" className="w-44" value={sort} onChange={(e) => setSort(e.target.value as TaskSort)}>
          <option value="due">Ordenar: prazo</option>
          <option value="priority">Ordenar: prioridade</option>
          <option value="created">Ordenar: mais recentes</option>
          <option value="title">Ordenar: título</option>
        </NativeSelect>
        {filtersActive && (
          <Button variant="ghost" onClick={() => setFilter(DEFAULT_TASK_FILTER)}>
            Limpar filtros
          </Button>
        )}
      </div>

      <Card>
        {visible.length === 0 ? (
          <EmptyState
            icon={CheckSquare}
            title={tasks.length === 0 ? 'Nenhuma tarefa ainda' : 'Nenhuma tarefa com estes filtros'}
            description={
              tasks.length === 0
                ? canEdit
                  ? 'Use o campo acima para adicionar uma tarefa rapidamente.'
                  : 'As tarefas deste workspace aparecerão aqui.'
                : 'Ajuste ou limpe os filtros para ver outras tarefas.'
            }
          />
        ) : (
          <ul className="px-1" aria-label="Tarefas">
            {visible.map((t) => (
              <TaskItem
                key={t.id}
                task={t}
                category={t.category_id ? categoryMap.get(t.category_id) : undefined}
                assigneeName={t.assignee_id ? memberMap.get(t.assignee_id) : undefined}
                projectName={t.project_id ? projectMap.get(t.project_id) : undefined}
                pending={pendingIds.has(t.id)}
                canEdit={canEdit}
                onToggle={(task) => void taskService.toggleDone(task).catch((e) => toast.error(errorMessage(e)))}
                onOpen={(task) => {
                  setEditing(task)
                  setFormOpen(true)
                }}
              />
            ))}
          </ul>
        )}
      </Card>
      <p className="text-xs text-fg-muted">{visible.length} de {tasks.length} tarefas</p>

      {formOpen && (
        <TaskFormDialog
          open
          onOpenChange={closeForm}
          task={editing}
          categories={categories}
          members={members}
          events={events}
          projects={projects}
          defaults={editing || !focusedProject ? undefined : { projectId: focusedProject }}
          onSubmit={async (input) => {
            if (!canEdit) throw new Error('Você tem acesso somente de leitura.')
            if (editing) await taskService.update(editing.id, input)
            else await taskService.create(workspace.id, input)
            toast.success(editing ? 'Tarefa atualizada.' : 'Tarefa criada.')
          }}
          onDelete={
            editing && canEdit
              ? () => {
                  setToDelete(editing)
                  closeForm(false)
                }
              : undefined
          }
        />
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir tarefa?"
        description={toDelete ? `“${toDelete.title}” será excluída em todos os dispositivos.` : ''}
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          if (toDelete) await taskService.remove(toDelete.id)
          toast.success('Tarefa excluída.')
        }}
      />
      <CategoryManagerDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} workspaceId={workspace.id} categories={categories} />
    </div>
  )
}
