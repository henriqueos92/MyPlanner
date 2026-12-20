import { addDays, endOfMonth, endOfWeek, format, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useMemo } from 'react'
import { cn } from '@/lib/utils'
import type { Occurrence } from '../lib/occurrences'
import { dateKey } from '../lib/time'

interface Props {
  cursor: Date
  occurrences: Occurrence[]
  weekStartsOn: 0 | 1
  onOpenMonth: (month: Date) => void
  onOpenDay: (day: Date) => void
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Calendário anual: 12 mini-meses; dias com compromissos ganham um ponto. */
export function YearView({ cursor, occurrences, weekStartsOn, onOpenMonth, onOpenDay }: Props) {
  const year = cursor.getFullYear()
  const busy = useMemo(() => {
    const counts = new Map<string, number>()
    for (const o of occurrences) {
      // Eventos de vários dias marcam cada dia coberto.
      for (let d = new Date(o.start); d < o.end || dateKey(d) === dateKey(o.start); d = addDays(d, 1)) {
        const k = dateKey(d)
        counts.set(k, (counts.get(k) ?? 0) + 1)
        if (d.getFullYear() > year) break
      }
    }
    return counts
  }, [occurrences, year])

  const weekdayLabels = useMemo(() => {
    const first = startOfWeek(new Date(year, 0, 1), { weekStartsOn })
    return Array.from({ length: 7 }, (_, i) => format(addDays(first, i), 'EEEEE', { locale: ptBR }).toUpperCase())
  }, [year, weekStartsOn])

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="grid grid-cols-2 gap-x-5 gap-y-6 sm:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: 12 }, (_, m) => {
          const month = new Date(year, m, 1, 12)
          const start = startOfWeek(startOfMonth(month), { weekStartsOn })
          const end = endOfWeek(endOfMonth(month), { weekStartsOn })
          const days: Date[] = []
          for (let d = start; d <= end; d = addDays(d, 1)) days.push(d)
          return (
            <section key={m} aria-label={format(month, 'MMMM', { locale: ptBR })}>
              <button
                type="button"
                onClick={() => onOpenMonth(month)}
                style={{ background: `var(--tab-${m + 1})` }}
                className="mb-1.5 flex min-h-9 w-full items-center rounded-md px-2.5 text-left text-sm font-semibold text-[var(--tab-ink)] hover:brightness-95"
              >
                {cap(format(month, 'MMMM', { locale: ptBR }))}
              </button>
              <div className="grid grid-cols-7 text-center text-[10px] font-medium text-fg-subtle" aria-hidden>
                {weekdayLabels.map((l, i) => (
                  <span key={i}>{l}</span>
                ))}
              </div>
              <div className="grid grid-cols-7">
                {days.map((d) => {
                  if (!isSameMonth(d, month)) return <span key={d.toISOString()} />
                  const count = busy.get(dateKey(d)) ?? 0
                  const label = `${format(d, "d 'de' MMMM", { locale: ptBR })}${count ? `, ${count} ${count === 1 ? 'compromisso' : 'compromissos'}` : ''}`
                  return (
                    <button
                      key={d.toISOString()}
                      type="button"
                      onClick={() => onOpenDay(d)}
                      aria-label={label}
                      className={cn(
                        'relative flex h-8 items-center justify-center rounded-md text-xs tabular-nums hover:bg-surface-secondary',
                        isToday(d) && 'bg-primary font-semibold text-primary-foreground hover:bg-primary',
                      )}
                    >
                      {format(d, 'd')}
                      {count > 0 && (
                        <span
                          aria-hidden
                          className={cn('absolute bottom-0.5 size-1 rounded-full bg-primary', isToday(d) && 'bg-primary-foreground')}
                        />
                      )}
                    </button>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
