import type { EventRow } from '@/infrastructure/supabase/database.types'
import { buildRRule } from './recurrence'
import { floatingToWall, instantFromWall, utcMidnightToLocalDate, wallTimeIn, wallToFloating } from './time'

export interface Occurrence {
  /** Chave única da ocorrência (id + início original). */
  key: string
  event: EventRow
  start: Date
  end: Date
  allDay: boolean
  /** Início original na série (ISO), para exceções e exclusões. */
  originalStart: string
  recurring: boolean
}

const DAY = 86_400_000
const MAX_OCCURRENCES_PER_EVENT = 1000

function overlaps(start: Date, end: Date, rangeStart: Date, rangeEnd: Date, allDay: boolean): boolean {
  // Eventos sem duração ainda aparecem no seu instante.
  const effectiveEnd = end.getTime() === start.getTime() && !allDay ? new Date(start.getTime() + 1) : end
  return start < rangeEnd && effectiveEnd > rangeStart
}

function toDisplay(event: EventRow, startIso: string, endIso: string): { start: Date; end: Date } {
  if (event.all_day) return { start: utcMidnightToLocalDate(startIso), end: utcMidnightToLocalDate(endIso) }
  return { start: new Date(startIso), end: new Date(endIso) }
}

/**
 * Expande eventos (inclusive recorrentes) em ocorrências dentro de [rangeStart, rangeEnd).
 * A recorrência é calculada no horário de parede do fuso do evento, preservando o horário
 * local através de mudanças de horário de verão. Exclusões (exdates) são respeitadas.
 */
export function expandOccurrences(events: EventRow[], rangeStart: Date, rangeEnd: Date): Occurrence[] {
  const result: Occurrence[] = []
  for (const event of events) {
    if (event.deleted_at) continue

    if (!event.recurrence_rule) {
      const { start, end } = toDisplay(event, event.starts_at, event.ends_at)
      if (overlaps(start, end, rangeStart, rangeEnd, event.all_day)) {
        result.push({
          key: event.id,
          event,
          start,
          end,
          allDay: event.all_day,
          originalStart: event.original_start ?? event.starts_at,
          recurring: !!event.recurrence_parent_id,
        })
      }
      continue
    }

    const tz = event.all_day ? 'UTC' : event.timezone
    const startWall = wallTimeIn(event.starts_at, tz)
    const durationMs = new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime()
    const exdates = new Set((event.recurrence_exdates ?? []).map((d) => new Date(d).getTime()))

    let rule
    try {
      rule = buildRRule(event.recurrence_rule, wallToFloating(startWall))
    } catch {
      continue // regra inválida vinda de outro cliente: ignora a expansão
    }
    // Margem de 2 dias cobre diferenças entre o fuso do evento e o do dispositivo.
    const from = new Date(rangeStart.getTime() - durationMs - 2 * DAY)
    const to = new Date(rangeEnd.getTime() + 2 * DAY)
    const floats = rule.between(from, to, true).slice(0, MAX_OCCURRENCES_PER_EVENT)

    for (const f of floats) {
      const startInstant = event.all_day ? f : instantFromWall(floatingToWall(f), tz)
      if (exdates.has(startInstant.getTime())) continue
      const startIso = startInstant.toISOString()
      const endIso = new Date(startInstant.getTime() + durationMs).toISOString()
      const { start, end } = toDisplay(event, startIso, endIso)
      if (!overlaps(start, end, rangeStart, rangeEnd, event.all_day)) continue
      result.push({ key: `${event.id}:${startIso}`, event, start, end, allDay: event.all_day, originalStart: startIso, recurring: true })
    }
  }
  return result.sort((a, b) => a.start.getTime() - b.start.getTime() || Number(b.allDay) - Number(a.allDay))
}

/** Ocorrências que tocam um dia local. */
export function occurrencesOnDay(occurrences: Occurrence[], day: Date): Occurrence[] {
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate())
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1)
  return occurrences.filter((o) => overlaps(o.start, o.end, start, end, o.allDay))
}
