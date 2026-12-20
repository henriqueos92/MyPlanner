import { format, isToday, isTomorrow } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CalendarSearch, CheckSquare } from 'lucide-react'
import { Link } from 'react-router'
import type { CategoryRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { EmptyState } from '@/components/ui/states'
import { occurrencesOnDay, type Occurrence } from '../lib/occurrences'
import { dateKey } from '../lib/time'
import { EventChip } from './EventChip'

interface Props {
  days: Date[]
  occurrences: Occurrence[]
  tasks: TaskRow[]
  categories: Map<string, CategoryRow>
  pendingIds: Set<string>
  onSelect: (o: Occurrence) => void
  searching: boolean
}

function dayLabel(d: Date): string {
  if (isToday(d)) return 'Hoje'
  if (isTomorrow(d)) return 'Amanhã'
  const s = format(d, "EEEE, d 'de' MMMM", { locale: ptBR })
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function ListView({ days, occurrences, tasks, categories, pendingIds, onSelect, searching }: Props) {
  const groups = days
    .map((day) => ({
      day,
      items: occurrencesOnDay(occurrences, day),
      tasks: tasks.filter((t) => t.due_date === dateKey(day)),
    }))
    .filter((g) => g.items.length || g.tasks.length)

  if (groups.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-surface">
        <EmptyState
          icon={CalendarSearch}
          title={searching ? 'Nada encontrado' : 'Nenhum compromisso no período'}
          description={searching ? 'Tente outro termo ou avance o período.' : 'Toque em “Novo evento” para adicionar um compromisso.'}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.day.toISOString()} aria-label={dayLabel(g.day)} className="flex flex-col gap-1.5">
          <h3 className="text-sm font-semibold text-fg-muted">{dayLabel(g.day)}</h3>
          <div className="flex flex-col gap-1.5 rounded-lg border border-border bg-surface p-2">
            {g.items.map((o) => (
              <EventChip key={o.key} occurrence={o} categories={categories} pending={pendingIds.has(o.event.id)} onSelect={onSelect} />
            ))}
            {g.tasks.map((t) => (
              <Link
                key={t.id}
                to={`/tarefas?abrir=${t.id}`}
                className="flex min-h-9 items-center gap-2 rounded-[6px] px-2 text-xs hover:bg-surface-secondary"
              >
                <CheckSquare className="size-3.5 text-fg-muted" aria-hidden />
                <span className="truncate">{t.title}</span>
                {t.due_time && <span className="ml-auto tabular-nums text-fg-muted">{t.due_time.slice(0, 5)}</span>}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
