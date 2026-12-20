import { addDays, addMonths, addYears, endOfMonth, endOfWeek, format, startOfDay, startOfMonth, startOfWeek } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import type { CalendarView } from '@/stores/calendarPrefsStore'

export interface ViewRange {
  start: Date
  end: Date // exclusivo
  days: Date[]
}

export const LIST_DAYS = 30

export function viewRange(view: CalendarView, cursor: Date, weekStartsOn: 0 | 1): ViewRange {
  let start: Date
  let end: Date
  if (view === 'day') {
    start = startOfDay(cursor)
    end = addDays(start, 1)
  } else if (view === 'week') {
    start = startOfWeek(cursor, { weekStartsOn })
    end = addDays(start, 7)
  } else if (view === 'year') {
    start = new Date(cursor.getFullYear(), 0, 1)
    end = new Date(cursor.getFullYear() + 1, 0, 1)
  } else if (view === 'month') {
    start = startOfWeek(startOfMonth(cursor), { weekStartsOn })
    end = addDays(endOfWeek(endOfMonth(cursor), { weekStartsOn }), 1)
    end = startOfDay(end)
  } else {
    start = startOfDay(cursor)
    end = addDays(start, LIST_DAYS)
  }
  const days: Date[] = []
  for (let d = start; d < end; d = addDays(d, 1)) days.push(d)
  return { start, end, days }
}

export function shiftCursor(view: CalendarView, cursor: Date, direction: 1 | -1): Date {
  if (view === 'day') return addDays(cursor, direction)
  if (view === 'week') return addDays(cursor, 7 * direction)
  if (view === 'month') return addMonths(cursor, direction)
  if (view === 'year') return addYears(cursor, direction)
  return addDays(cursor, LIST_DAYS * direction)
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function viewTitle(view: CalendarView, cursor: Date, weekStartsOn: 0 | 1): string {
  if (view === 'day') return cap(format(cursor, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR }))
  if (view === 'month') return cap(format(cursor, "MMMM 'de' yyyy", { locale: ptBR }))
  if (view === 'year') return String(cursor.getFullYear())
  const { start, end } = viewRange(view, cursor, weekStartsOn)
  const last = addDays(end, -1)
  const sameMonth = start.getMonth() === last.getMonth()
  return sameMonth
    ? `${format(start, 'd', { locale: ptBR })} – ${format(last, "d 'de' MMMM 'de' yyyy", { locale: ptBR })}`
    : `${format(start, "d 'de' MMM", { locale: ptBR })} – ${format(last, "d 'de' MMM 'de' yyyy", { locale: ptBR })}`
}
