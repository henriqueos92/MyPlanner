import { CalendarDays, FolderKanban, ListChecks, MoreHorizontal, Pencil, Plus, Trash2, User } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { EmptyState } from '@/components/ui/states'
import { useTasks } from '@/hooks/usePlannerData'
import { useWorkspaceMembers } from '@/hooks/useWorkspaceMembers'
import type { ProjectRow, ProjectStatus } from '@/infrastructure/supabase/database.types'
import { errorMessage } from '@/lib/utils'
import { projectService } from '@/services/planning/planningService'
import { PROJECT_STATUS_LABEL, projectProgress } from '@/services/planning/planningRules'
import { dateKey, parseDateKey } from '@/modules/calendar/lib/time'
import { useProjects } from './hooks'
import { ProjectFormDialog } from './ProjectFormDialog'

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })
const ORDER: ProjectStatus[] = ['active', 'planned', 'paused', 'completed', 'cancelled']

export function ProjectsView({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const projects = useProjects(workspaceId)
  const tasks = useTasks(workspaceId)
  const members = useWorkspaceMembers(workspaceId)
  const [editing, setEditing] = useState<ProjectRow | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<ProjectRow | null>(null)
  const memberName = useMemo(() => new Map(members.map((m) => [m.userId, m.fullName])), [members])
  const sorted = useMemo(
    () => [...projects].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || a.name.localeCompare(b.name, 'pt-BR')),
    [projects],
  )
  // Data local (não UTC), fixada na montagem da tela.
  const [today] = useState(() => dateKey(new Date()))

  return (
    <section aria-label="Projetos" className="flex flex-col gap-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={() => setEditing('new')}>
            <Plus /> Novo projeto
          </Button>
        </div>
      )}
      {sorted.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="Nenhum projeto ainda"
          description="Agrupe tarefas relacionadas e acompanhe o andamento pelo que já foi concluído."
          action={canEdit && <Button onClick={() => setEditing('new')}>Criar projeto</Button>}
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map((p) => {
            const prog = projectProgress(tasks.filter((t) => t.project_id === p.id))
            const late = p.due_date && p.due_date < today && p.status !== 'completed' && p.status !== 'cancelled'
            return (
              <li key={p.id}>
                <Card className="flex h-full flex-col gap-3 overflow-hidden p-4" style={{ borderTop: `4px solid ${p.color}` }}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate font-semibold">{p.name}</h3>
                      <Badge tone={p.status === 'active' ? 'primary' : p.status === 'cancelled' ? 'danger' : 'neutral'} className="mt-1">
                        {PROJECT_STATUS_LABEL[p.status]}
                      </Badge>
                    </div>
                    {canEdit && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Ações do projeto ${p.name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(p)}>
                            <Pencil /> Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-danger-strong" onSelect={() => setToDelete(p)}>
                            <Trash2 /> Excluir
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                  {p.description && <p className="line-clamp-2 text-sm text-fg-muted">{p.description}</p>}
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
                    {p.due_date && (
                      <span className={late ? 'font-medium text-danger-strong' : undefined}>
                        <CalendarDays className="mr-1 inline size-3.5" aria-hidden />
                        {late ? 'Atrasado: ' : 'Prazo: '}
                        {dateFmt.format(parseDateKey(p.due_date))}
                      </span>
                    )}
                    {p.owner_id && memberName.get(p.owner_id) && (
                      <span>
                        <User className="mr-1 inline size-3.5" aria-hidden />
                        {memberName.get(p.owner_id)}
                      </span>
                    )}
                  </div>
                  <div className="mt-auto flex flex-col gap-1.5">
                    <div className="flex justify-between text-xs text-fg-muted">
                      <span>
                        {prog.done} de {prog.total} tarefas
                      </span>
                      <span>{Math.round(prog.ratio * 100)}%</span>
                    </div>
                    <Progress value={prog.ratio} label={`Progresso do projeto ${p.name}`} />
                    <Button asChild variant="outline" size="sm" className="mt-2 self-start">
                      <Link to={`/tarefas?projeto=${p.id}`}>
                        <ListChecks /> Ver tarefas
                      </Link>
                    </Button>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      {editing && (
        <ProjectFormDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          project={editing === 'new' ? undefined : editing}
          members={members}
          onSubmit={async (v) => {
            if (editing === 'new') await projectService.create(workspaceId, v)
            else await projectService.update(editing.id, v)
            toast.success(editing === 'new' ? 'Projeto criado.' : 'Projeto atualizado.')
          }}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir projeto?"
        description="As tarefas do projeto continuam existindo, apenas deixam de estar vinculadas a ele."
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          try {
            await projectService.remove(toDelete!.id)
            toast.success('Projeto excluído.')
          } catch (e) {
            toast.error(errorMessage(e))
          }
        }}
      />
    </section>
  )
}
