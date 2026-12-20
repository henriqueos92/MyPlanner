import type { OutlookEventInput } from '@/services/outlook/outlookService'
import { eventInputToRow, type EventInput } from './eventService'

/** Converte o formulário de evento para o formato de escrita no Outlook. */
export function toOutlookInput(input: EventInput): OutlookEventInput {
  const row = eventInputToRow(input)
  return {
    title: row.title!,
    description: row.description ?? '',
    location: row.location ?? '',
    allDay: row.all_day!,
    startsAt: row.starts_at!,
    endsAt: row.ends_at!,
    recurrenceRule: row.recurrence_rule ?? null,
    // O Outlook guarda um lembrete por evento: usa o mais próximo do início.
    reminderMinutes: input.reminderMinutes.length ? Math.min(...input.reminderMinutes) : null,
  }
}
