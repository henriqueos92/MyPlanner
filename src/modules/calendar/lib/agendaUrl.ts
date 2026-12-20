import type { CalendarView } from '@/stores/calendarPrefsStore'
import { dateKey } from './time'

/** Endereço da agenda: /agenda?visao=month&data=2026-03-01 (as abas do planner usam isso). */
export const VIEW_PARAM = 'visao'
export const DATE_PARAM = 'data'

const VIEWS: CalendarView[] = ['day', 'week', 'month', 'year', 'list']

export function agendaHref(view: CalendarView, date: Date): string {
  return `/agenda?${VIEW_PARAM}=${view}&${DATE_PARAM}=${dateKey(date)}`
}

export function parseView(value: string | null): CalendarView | null {
  return VIEWS.includes(value as CalendarView) ? (value as CalendarView) : null
}

/** "2026-03-01" → data local (meio-dia evita virar o dia por fuso). Inválida → null. */
export function parseDateParam(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [y, m, d] = value.split('-').map(Number)
  const date = new Date(y, m - 1, d, 12)
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null
}
