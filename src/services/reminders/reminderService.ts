import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { ReminderRow } from '@/infrastructure/supabase/database.types'
import { buildRRule } from '@/modules/calendar/lib/recurrence'
import { floatingToWall, instantFromWall, wallTimeIn, wallToFloating } from '@/modules/calendar/lib/time'

export interface ReminderInput {
  title: string
  notes: string
  remindAt: Date
  recurrenceRule: string | null
  eventId: string | null
  taskId: string | null
}

function toRow(input: ReminderInput): Partial<ReminderRow> {
  return {
    title: input.title.trim(),
    notes: input.notes,
    remind_at: input.remindAt.toISOString(),
    recurrence_rule: input.recurrenceRule,
    event_id: input.eventId,
    task_id: input.taskId,
  }
}

/** Próxima ocorrência de um lembrete recorrente depois de `after`, no fuso do dispositivo. */
export function nextReminderTime(reminder: ReminderRow, after: Date, timeZone: string): Date | null {
  if (!reminder.recurrence_rule) return null
  const rule = buildRRule(reminder.recurrence_rule, wallToFloating(wallTimeIn(reminder.remind_at, timeZone)))
  const next = rule.after(wallToFloating(wallTimeIn(after, timeZone)), false)
  return next ? instantFromWall(floatingToWall(next), timeZone) : null
}

export const SNOOZE_OPTIONS = [
  { label: '10 minutos', minutes: 10 },
  { label: '1 hora', minutes: 60 },
  { label: 'Amanhã', minutes: 24 * 60 },
] as const

export const reminderService = {
  create(workspaceId: string, input: ReminderInput) {
    return syncedRepository.create('reminder', workspaceId, toRow(input) as never)
  },
  update(id: string, input: ReminderInput) {
    return syncedRepository.update('reminder', id, { ...toRow(input), completed_at: null } as never)
  },
  /** Concluir: recorrente avança para a próxima data; simples é marcado como concluído. */
  async complete(reminder: ReminderRow, timeZone: string) {
    const next = nextReminderTime(reminder, new Date(Math.max(Date.now(), new Date(reminder.remind_at).getTime())), timeZone)
    if (next) return syncedRepository.update('reminder', reminder.id, { remind_at: next.toISOString() } as never)
    return syncedRepository.update('reminder', reminder.id, { completed_at: new Date().toISOString() } as never)
  },
  reopen(reminder: ReminderRow) {
    return syncedRepository.update('reminder', reminder.id, { completed_at: null } as never)
  },
  snooze(reminder: ReminderRow, minutes: number) {
    return syncedRepository.update('reminder', reminder.id, {
      remind_at: new Date(Date.now() + minutes * 60_000).toISOString(),
      completed_at: null,
    } as never)
  },
  remove(id: string) {
    return syncedRepository.remove('reminder', id)
  },
}
