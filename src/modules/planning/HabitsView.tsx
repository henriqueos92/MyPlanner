import { Archive, ArchiveRestore, Check, Flame, MoreHorizontal, Pencil, Plus, Repeat, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { EmptyState } from '@/components/ui/states'
import type { HabitRow } from '@/infrastructure/supabase/database.types'
import { readableTextOn } from '@/lib/color'
import { cn, errorMessage } from '@/lib/utils'
import { dateKey } from '@/modules/calendar/lib/time'
import { habitService } from '@/services/planning/planningService'
import { completionRate, currentStreak, describeHabit, isDueOn, logDates } from '@/services/planning/planningRules'
import { useGoals, useHabitLogs, useHabits } from './hooks'
import { HabitFormDialog } from './HabitFormDialog'

const dayFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
const fullFmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })

function lastDays(n: number): Date[] {
  const t = new Date()
  return Array.from({ length: n }, (_, i) => new Date(t.getFullYear(), t.getMonth(), t.getDate() - (n - 1 - i)))
}

export function HabitsView({ workspaceId }: { workspaceId: string }) {
  const habits = useHabits(workspaceId)
  const logs = useHabitLogs(workspaceId)
  const goals = useGoals(workspaceId)
  const [editing, setEditing] = useState<HabitRow | 'new' | null>(null)
  const [toDelete, setToDelete] = useState<HabitRow | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const week = useMemo(() => lastDays(7), [])
  const active = habits.filter((h) => !h.archived_at).sort((a, b) => a.sort_order - b.sort_order)
  const archived = habits.filter((h) => h.archived_at)

  async function toggle(h: HabitRow, day: Date) {
    try {
      await habitService.toggle(h, day)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  function renderHabit(h: HabitRow) {
    const done = logDates(logs, h.id)
    const streak = currentStreak(h, done)
    const rate = completionRate(h, done)
    const fg = readableTextOn(h.color)
    return (
      <li key={h.id}>
        <Card className={cn('flex flex-col gap-3 p-4', h.archived_at && 'opacity-70')}>
          <div className="flex items-start gap-3">
            <span className="mt-1 size-3 shrink-0 rounded-full" style={{ backgroundColor: h.color }} aria-hidden />
            <div className="min-w-0 flex-1">
              <h3 className="font-semibold">{h.name}</h3>
              <p className="text-xs text-fg-muted">
                <Repeat className="mr-1 inline size-3" aria-hidden />
                {describeHabit(h)}
              </p>
            </div>
            <div className="text-right text-xs text-fg-muted">
              <p className="font-semibold text-fg" aria-label={`Sequência: ${streak} ${h.frequency === 'weekly' ? 'semanas' : 'dias'}`}>
                <Flame className="mr-0.5 inline size-3.5 text-warning" aria-hidden />
                {streak} {h.frequency === 'weekly' ? (streak === 1 ? 'semana' : 'semanas') : streak === 1 ? 'dia' : 'dias'}
              </p>
              <p>{Math.round(rate * 100)}% em 30 dias</p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`Ações do hábito ${h.name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing(h)}>
                  <Pencil /> Editar
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void habitService.archive(h, !h.archived_at).catch((e) => toast.error(errorMessage(e)))}>
                  {h.archived_at ? <ArchiveRestore /> : <Archive />} {h.archived_at ? 'Reativar' : 'Arquivar'}
                </DropdownMenuItem>
                <DropdownMenuItem className="text-danger-strong" onSelect={() => setToDelete(h)}>
                  <Trash2 /> Excluir
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {!h.archived_at && (
            <ul className="grid grid-cols-7 gap-1.5" aria-label={`Últimos 7 dias de ${h.name}`}>
              {week.map((d, i) => {
                const key = dateKey(d)
                const checked = done.has(key)
                const due = isDueOn(h, d)
                const isToday = i === week.length - 1
                return (
                  <li key={key} className="flex flex-col items-center gap-1">
                    <span className={cn('text-[11px] capitalize text-fg-muted', isToday && 'font-semibold text-fg')}>{isToday ? 'hoje' : dayFmt.format(d).replace('.', '')}</span>
                    <button
                      type="button"
                      aria-pressed={checked}
                      aria-label={`${h.name}, ${fullFmt.format(d)}${due ? '' : ' (dia livre)'}`}
                      onClick={() => void toggle(h, d)}
                      className={cn(
                        'flex size-10 items-center justify-center rounded-full border transition-colors',
                        checked ? 'border-transparent' : due ? 'border-border bg-surface' : 'border-dashed border-border bg-transparent',
                      )}
                      style={checked ? { backgroundColor: h.color, color: fg } : undefined}
                    >
                      {checked && <Check className="size-5" aria-hidden />}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>
      </li>
    )
  }

  return (
    <section aria-label="Hábitos" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">Seus hábitos são pessoais — outros membros do workspace não os veem.</p>
        <Button onClick={() => setEditing('new')}>
          <Plus /> Novo hábito
        </Button>
      </div>
      {active.length === 0 ? (
        <EmptyState
          icon={Repeat}
          title="Nenhum hábito ativo"
          description="Marque o dia com um toque e acompanhe a sequência e a constância dos últimos 30 dias."
          action={<Button onClick={() => setEditing('new')}>Criar hábito</Button>}
        />
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">{active.map(renderHabit)}</ul>
      )}
      {archived.length > 0 && (
        <div className="flex flex-col gap-3">
          <Button variant="link" className="self-start" aria-expanded={showArchived} onClick={() => setShowArchived((s) => !s)}>
            {showArchived ? 'Ocultar' : 'Mostrar'} arquivados ({archived.length})
          </Button>
          {showArchived && <ul className="grid gap-3 lg:grid-cols-2">{archived.map(renderHabit)}</ul>}
        </div>
      )}

      {editing && (
        <HabitFormDialog
          habit={editing === 'new' ? undefined : editing}
          goals={goals}
          onClose={() => setEditing(null)}
          onSubmit={async (v) => {
            if (editing === 'new') await habitService.create(workspaceId, v)
            else await habitService.update(editing.id, v)
            toast.success(editing === 'new' ? 'Hábito criado.' : 'Hábito atualizado.')
          }}
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir hábito?"
        description="O histórico de registros também deixa de aparecer. Se quiser só pausar, use Arquivar."
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          try {
            await habitService.remove(toDelete!.id)
            toast.success('Hábito excluído.')
          } catch (e) {
            toast.error(errorMessage(e))
          }
        }}
      />
    </section>
  )
}
