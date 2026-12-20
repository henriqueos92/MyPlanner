import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { EventRow } from '@/infrastructure/supabase/database.types'
import type { Occurrence } from '@/modules/calendar/lib/occurrences'
import { specToRRule, type RecurrenceSpec } from '@/modules/calendar/lib/recurrence'
import { combineInZone, dateKeyToUtcMidnight } from '@/modules/calendar/lib/time'

export interface EventInput {
  title: string
  description: string
  location: string
  allDay: boolean
  startDate: string // YYYY-MM-DD
  startTime: string // HH:mm
  endDate: string
  endTime: string
  timezone: string
  recurrence: RecurrenceSpec
  categoryId: string | null
  color: string | null
  reminderMinutes: number[]
}

export type EditScope = 'this' | 'all'

function addDays(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + days))
  return dt.toISOString().slice(0, 10)
}

/** Converte o formulário em colunas do banco. Dia inteiro: fim exclusivo à meia-noite UTC. */
export function eventInputToRow(input: EventInput): Partial<EventRow> {
  let starts: string
  let ends: string
  if (input.allDay) {
    starts = dateKeyToUtcMidnight(input.startDate)
    ends = dateKeyToUtcMidnight(addDays(input.endDate, 1))
  } else {
    starts = combineInZone(input.startDate, input.startTime, input.timezone).toISOString()
    ends = combineInZone(input.endDate, input.endTime, input.timezone).toISOString()
  }
  if (ends < starts) throw new Error('O término deve ser depois do início.')
  return {
    title: input.title.trim(),
    description: input.description,
    location: input.location.trim(),
    all_day: input.allDay,
    starts_at: starts,
    ends_at: ends,
    timezone: input.timezone,
    recurrence_rule: specToRRule(input.recurrence),
    category_id: input.categoryId,
    color: input.color,
    reminder_minutes: [...new Set(input.reminderMinutes)].sort((a, b) => a - b),
  }
}

export const eventService = {
  async create(workspaceId: string, input: EventInput): Promise<EventRow> {
    return syncedRepository.create('event', workspaceId, eventInputToRow(input) as never)
  },

  /**
   * Edita um evento.
   * - Evento simples ou exceção já existente: atualiza o próprio registro.
   * - Ocorrência de série com escopo "this": cria uma exceção e oculta a ocorrência original.
   * - Escopo "all": atualiza a série inteira.
   */
  async update(occurrence: Occurrence, input: EventInput, scope: EditScope): Promise<void> {
    const event = occurrence.event
    const values = eventInputToRow(input)
    const isSeries = !!event.recurrence_rule

    if (!isSeries || scope === 'all') {
      await syncedRepository.update('event', event.id, values as never)
      return
    }
    await syncedRepository.update('event', event.id, {
      recurrence_exdates: [...event.recurrence_exdates, occurrence.originalStart],
    } as never)
    await syncedRepository.create('event', event.workspace_id, {
      ...values,
      recurrence_rule: null,
      recurrence_parent_id: event.id,
      original_start: occurrence.originalStart,
    } as never)
  },

  async remove(occurrence: Occurrence, scope: EditScope, allEvents: EventRow[] = []): Promise<void> {
    const event = occurrence.event
    if (event.recurrence_rule && scope === 'this') {
      await syncedRepository.update('event', event.id, {
        recurrence_exdates: [...event.recurrence_exdates, occurrence.originalStart],
      } as never)
      return
    }
    if (event.recurrence_parent_id && scope === 'all') {
      await this.removeSeries(event.recurrence_parent_id, allEvents)
      return
    }
    if (event.recurrence_rule) {
      await this.removeSeries(event.id, allEvents)
      return
    }
    await syncedRepository.remove('event', event.id)
  },

  async removeSeries(seriesId: string, allEvents: EventRow[]): Promise<void> {
    await syncedRepository.remove('event', seriesId)
    // O servidor também exclui as exceções (trigger); localmente já as ocultamos.
    for (const child of allEvents.filter((e) => e.recurrence_parent_id === seriesId && !e.deleted_at)) {
      await syncedRepository.remove('event', child.id)
    }
  },

  /** Arrastar e soltar: move mantendo a duração (somente eventos não recorrentes). */
  async move(occurrence: Occurrence, newStart: Date): Promise<void> {
    const event = occurrence.event
    if (event.recurrence_rule) throw new Error('Para mover um evento recorrente, edite-o.')
    const duration = new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime()
    await syncedRepository.update('event', event.id, {
      starts_at: newStart.toISOString(),
      ends_at: new Date(newStart.getTime() + duration).toISOString(),
    } as never)
  },
}
