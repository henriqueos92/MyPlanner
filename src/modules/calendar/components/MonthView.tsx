import { format, isSameMonth, isToday } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import type { CategoryRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { cn } from '@/lib/utils'
import { eventColor } from '../lib/colors'
import { occurrencesOnDay, type Occurrence } from '../lib/occurrences'
import { dateKey } from '../lib/time'
import { EventChip } from './EventChip'

const MAX_VISIBLE = 3

interface Props {
  cursor: Date
  days: Date[]
  occurrences: Occurrence[]
  tasks: TaskRow[]
  categories: Map<string, CategoryRow>
  pendingIds: Set<string>
  canEdit: boolean
  onSelect: (o: Occurrence) => void
  onOpenDay: (day: Date) => void
  onCreateAt: (start: Date, allDay: boolean) => void
}

export function MonthView({ cursor, days, occurrences, tasks, categories, pendingIds, canEdit, onSelect, onOpenDay, onCreateAt }: Props) {
  const weekdays = days.slice(0, 7)
  const tasksByDay = new Map<string, TaskRow[]>()
  for (const t of tasks) if (t.due_date) tasksByDay.set(t.due_date, [...(tasksByDay.get(t.due_date) ?? []), t])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface">
      <div className="grid grid-cols-7 border-b border-border">
        {weekdays.map((d) => (
          <div key={d.toISOString()} className="py-2 text-center text-[11px] font-medium uppercase tracking-wide text-fg-muted">
            {format(d, 'EEEE', { locale: ptBR }).slice(0, 3)}
          </div>
        ))}
      </div>
      <div className="grid min-h-0 flex-1 auto-rows-[minmax(0,1fr)] grid-cols-7">
        {days.map((day) => {
          const items = occurrencesOnDay(occurrences, day)
          const dayTasks = tasksByDay.get(dateKey(day)) ?? []
          const extra = items.length - MAX_VISIBLE
          return (
            <div
              key={day.toISOString()}
              className={cn(
                'flex min-h-16 min-w-0 flex-col gap-0.5 overflow-hidden border-b border-l border-border p-1 first:border-l-0 [&:nth-child(7n+1)]:border-l-0',
                !isSameMonth(day, cursor) && 'bg-background/60',
                canEdit && 'cursor-cell',
              )}
              onClick={() => (canEdit ? onCreateAt(new Date(day.getFullYear(), day.getMonth(), day.getDate(), 9), false) : onOpenDay(day))}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  onOpenDay(day)
                }}
                className={cn(
                  'grid size-7 place-items-center self-end rounded-full text-xs font-medium sm:self-start',
                  !isSameMonth(day, cursor) && 'text-fg-muted',
                  isToday(day) && 'bg-primary text-primary-foreground',
                )}
                aria-label={format(day, "d 'de' MMMM", { locale: ptBR })}
              >
                {format(day, 'd')}
              </button>
              {/* iPhone: pontos coloridos; iPad/desktop: chips */}
              <div className="flex flex-wrap gap-1 sm:hidden">
                {items.slice(0, 4).map((o) => (
                  <span key={o.key} className="size-1.5 rounded-full" style={{ backgroundColor: eventColor(o.event, categories) }} />
                ))}
                {dayTasks.length > 0 && <span className="size-1.5 rounded-full bg-fg-muted" />}
              </div>
              <div className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                {items.slice(0, MAX_VISIBLE).map((o) => (
                  <EventChip key={o.key} occurrence={o} categories={categories} pending={pendingIds.has(o.event.id)} onSelect={onSelect} compact />
                ))}
                {extra > 0 && (
                  <button
                    type="button"
                    className="px-1.5 text-left text-xs font-medium text-fg-muted hover:text-fg"
                    onClick={(e) => {
                      e.stopPropagation()
                      onOpenDay(day)
                    }}
                  >
                    +{extra} mais
                  </button>
                )}
                {dayTasks.length > 0 && (
                  <span className="truncate px-1.5 text-[11px] text-fg-muted">
                    {dayTasks.length} {dayTasks.length === 1 ? 'tarefa' : 'tarefas'}
                  </span>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
