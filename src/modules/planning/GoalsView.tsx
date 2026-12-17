import { CalendarDays, Check, Minus, MoreHorizontal, Pencil, Plus, Target, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Progress } from '@/components/ui/progress'
import { EmptyState } from '@/components/ui/states'
import type { GoalRow } from '@/infrastructure/supabase/database.types'
import { errorMessage } from '@/lib/utils'
import { parseDateKey } from '@/modules/calendar/lib/time'
import { goalService } from '@/services/planning/planningService'
import { formatNumber, goalProgress } from '@/services/planning/planningRules'
import { useGoals, useProjects } from './hooks'
import { GoalFormDialog } from './GoalFormDialog'

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Passo do ajuste rápido: 1 para metas pequenas, maior para alvos grandes. */
function stepOf(g: GoalRow): number {
  const span = Math.abs(g.target_value - g.start_value)
  return span <= 20 ? 1 : span <= 200 ? 5 : Math.pow(10, Math.floor(Math.log10(span)) - 1)
}

export function GoalsView({ workspaceId, canEdit }: { workspaceId: string; canEdit: boolean }) {
  const goals = useGoals(workspaceId)
  const projects = useProjects(workspaceId)
  const [editing, setEditing] = useState<GoalRow | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<GoalRow | null>(null)
  const projectName = useMemo(() => new Map(projects.map((p) => [p.id, p.name])), [projects])
  const sorted = useMemo(
    () => [...goals].sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at) || (a.target_date ?? '9999').localeCompare(b.target_date ?? '9999')),
    [goals],
  )

  async function nudge(g: GoalRow, dir: 1 | -1) {
    const towardTarget = Math.sign(g.target_value - g.start_value)
    try {
      await goalService.setProgress(g, Math.round((g.current_value + dir * towardTarget * stepOf(g)) * 100) / 100)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <section aria-label="Metas" className="flex flex-col gap-4">
      {canEdit && (
        <div className="flex justify-end">
          <Button onClick={() => setEditing('new')}>
            <Plus /> Nova meta
          </Button>
        </div>
      )}
      {sorted.length === 0 ? (
        <EmptyState
          icon={Target}
          title="Nenhuma meta ainda"
          description="Defina um alvo mensurável — livros lidos, quilos, economias, horas de estudo — e acompanhe o progresso."
          action={canEdit && <Button onClick={() => setEditing('new')}>Criar meta</Button>}
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sorted.map((g) => {
            const ratio = goalProgress(g)
            return (
              <li key={g.id}>
                <Card className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <h3 className="font-semibold">{g.title}</h3>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {g.completed_at && (
                          <Badge tone="primary">
                            <Check className="mr-1 inline size-3" aria-hidden /> Concluída
                          </Badge>
                        )}
                        {g.project_id && projectName.get(g.project_id) && <Badge>{projectName.get(g.project_id)}</Badge>}
                      </div>
                    </div>
                    {canEdit && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={`Ações da meta ${g.title}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setEditing(g)}>
                            <Pencil /> Editar
                          </DropdownMenuItem>
                          <DropdownMenuItem className="text-danger-strong" onSelect={() => setToDelete(g)}>
                            <Trash2 /> Excluir
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                  {g.description && <p className="line-clamp-2 text-sm text-fg-muted">{g.description}</p>}
                  <div className="mt-auto flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-lg font-semibold tabular-nums">
                        {formatNumber(g.current_value)} <span className="text-sm font-normal text-fg-muted">de {formatNumber(g.target_value)} {g.unit}</span>
                      </span>
                      <span className="text-sm text-fg-muted">{Math.round(ratio * 100)}%</span>
                    </div>
                    <Progress value={ratio} label={`Progresso da meta ${g.title}`} />
                    <div className="mt-1 flex items-center justify-between gap-2">
                      {g.target_date ? (
                        <span className="text-xs text-fg-muted">
                          <CalendarDays className="mr-1 inline size-3.5" aria-hidden />
                          {dateFmt.format(parseDateKey(g.target_date))}
                        </span>
                      ) : (
                        <span />
                      )}
                      {canEdit && (
                        <div className="flex gap-1">
                          <Button variant="outline" size="icon-sm" aria-label={`Diminuir progresso de ${g.title}`} onClick={() => void nudge(g, -1)}>
                            <Minus />
                          </Button>
                          <Button variant="outline" size="icon-sm" aria-label={`Avançar progresso de ${g.title}`} onClick={() => void nudge(g, 1)}>
                            <Plus />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      {editing && (
        <GoalFormDialog
          goal={editing === 'new' ? undefined : editing}
          projects={projects}
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            if (editing === 'new') await goalService.create(workspaceId, v)
            else await goalService.update(editing.id, v)
            toast.success(editing === 'new' ? 'Meta criada.' : 'Meta atualizada.')
          }}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir meta?"
        description="Hábitos ligados a ela continuam existindo, sem o vínculo."
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          try {
            await goalService.remove(toDelete!.id)
            toast.success('Meta excluída.')
          } catch (e) {
            toast.error(errorMessage(e))
          }
        }}
      />
    </section>
  )
}
