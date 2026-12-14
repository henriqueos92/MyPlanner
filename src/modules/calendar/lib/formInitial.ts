import type { EventRow } from '@/infrastructure/supabase/database.types'
import type { EditScope } from '@/services/calendar/eventService'
import type { EventFormInitial } from '../components/EventFormDialog'
import type { Occurrence } from './occurrences'
import { rruleToSpec } from './recurrence'
import { dateKey, utcMidnightToLocalDate, wallTimeIn } from './time'

const pad = (n: number) => String(n).padStart(2, '0')

/** Valores iniciais do formulário a partir de um evento (série ou ocorrência). */
export function initialFromEvent(event: EventRow, occurrence: Occurrence | null, scope: EditScope): EventFormInitial {
  const useOccurrence = occurrence && scope === 'this'
  const startIso = useOccurrence ? occurrence.originalStart : event.starts_at
  const duration = new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime()
  const endIso = new Date(new Date(startIso).getTime() + duration).toISOString()
  let startDate: string, endDate: string, startTime: string, endTime: string
  if (event.all_day) {
    startDate = dateKey(utcMidnightToLocalDate(startIso))
    endDate = dateKey(new Date(utcMidnightToLocalDate(endIso).getTime() - 86_400_000))
    startTime = '09:00'
    endTime = '10:00'
  } else {
    const s = wallTimeIn(startIso, event.timezone)
    const e = wallTimeIn(endIso, event.timezone)
    startDate = `${s.year}-${pad(s.month + 1)}-${pad(s.day)}`
    endDate = `${e.year}-${pad(e.month + 1)}-${pad(e.day)}`
    startTime = `${pad(s.hour)}:${pad(s.minute)}`
    endTime = `${pad(e.hour)}:${pad(e.minute)}`
  }
  return {
    title: event.title,
    allDay: event.all_day,
    startDate,
    startTime,
    endDate,
    endTime,
    timezone: event.timezone,
    location: event.location,
    description: event.description,
    categoryId: event.category_id,
    color: event.color,
    recurrence: useOccurrence ? undefined : rruleToSpec(event.recurrence_rule),
    reminderMinutes: event.reminder_minutes,
  }
}
