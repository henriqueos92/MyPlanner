// Criação, edição e exclusão de eventos no Outlook (exige Calendars.ReadWrite).

import { GraphError, type GraphClient } from './graph.ts'
import type { GraphEvent } from './mapping.ts'

export interface OutlookEventInput {
  title: string
  description: string
  location: string
  allDay: boolean
  /** ISO (instantes reais) para eventos com horário; datas flutuantes (meia-noite UTC) para dia inteiro. */
  startsAt: string
  endsAt: string
  /** RRULE opcional (mesmo formato do My Planner). */
  recurrenceRule?: string | null
  reminderMinutes?: number | null
}

const DAY_NAMES = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']
const RRULE_DAYS: Record<string, number> = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 }

/** RRULE simples → patternedRecurrence da Graph. */
export function rruleToGraphRecurrence(rule: string, startDate: string): Record<string, unknown> {
  const parts = Object.fromEntries(
    rule.replace(/^RRULE:/, '').split(';').map((kv) => kv.split('=') as [string, string]),
  )
  const interval = Number(parts.INTERVAL ?? 1)
  const start = new Date(`${startDate}T00:00:00Z`)
  let pattern: Record<string, unknown>
  switch (parts.FREQ) {
    case 'DAILY':
      pattern = { type: 'daily', interval }
      break
    case 'WEEKLY': {
      const days = (parts.BYDAY ? parts.BYDAY.split(',') : [Object.keys(RRULE_DAYS)[(start.getUTCDay() + 6) % 7]]).map(
        (d: string) => DAY_NAMES[RRULE_DAYS[d]],
      )
      pattern = { type: 'weekly', interval, daysOfWeek: days, firstDayOfWeek: 'sunday' }
      break
    }
    case 'MONTHLY':
      pattern = { type: 'absoluteMonthly', interval, dayOfMonth: start.getUTCDate() }
      break
    case 'YEARLY':
      pattern = { type: 'absoluteYearly', interval, dayOfMonth: start.getUTCDate(), month: start.getUTCMonth() + 1 }
      break
    default:
      throw new Error('Recorrência não suportada para o Outlook')
  }
  let range: Record<string, unknown> = { type: 'noEnd', startDate }
  if (parts.COUNT) range = { type: 'numbered', startDate, numberOfOccurrences: Number(parts.COUNT) }
  else if (parts.UNTIL) {
    const u = parts.UNTIL as string
    range = { type: 'endDate', startDate, endDate: `${u.slice(0, 4)}-${u.slice(4, 6)}-${u.slice(6, 8)}` }
  }
  return { pattern, range }
}

function toGraphDate(iso: string, allDay: boolean) {
  if (allDay) return { dateTime: `${iso.slice(0, 10)}T00:00:00`, timeZone: 'UTC' }
  return { dateTime: new Date(iso).toISOString().replace('Z', ''), timeZone: 'UTC' }
}

export function toGraphEventBody(input: OutlookEventInput): Record<string, unknown> {
  const body: Record<string, unknown> = {
    subject: input.title,
    body: { contentType: 'text', content: input.description ?? '' },
    location: { displayName: input.location ?? '' },
    isAllDay: input.allDay,
    start: toGraphDate(input.startsAt, input.allDay),
    end: toGraphDate(input.endsAt, input.allDay),
  }
  if (input.recurrenceRule) body.recurrence = rruleToGraphRecurrence(input.recurrenceRule, input.startsAt.slice(0, 10))
  if (input.reminderMinutes !== undefined) {
    body.isReminderOn = input.reminderMinutes !== null
    if (input.reminderMinutes !== null) body.reminderMinutesBeforeStart = input.reminderMinutes
  }
  return body
}

const PREFER_UTC = { Prefer: 'outlook.timezone="UTC"' }

export async function createOutlookEvent(graph: GraphClient, externalCalendarId: string, input: OutlookEventInput) {
  const { data } = await graph.request<GraphEvent>(`/me/calendars/${encodeURIComponent(externalCalendarId)}/events`, {
    method: 'POST',
    body: toGraphEventBody(input),
    headers: PREFER_UTC,
  })
  return data!
}

export class WriteConflictError extends Error {
  constructor() {
    super('O evento foi alterado no Outlook depois da sua última sincronização.')
    this.name = 'WriteConflictError'
  }
}

/** Atualiza com concorrência otimista (If-Match com o changeKey conhecido). */
export async function updateOutlookEvent(
  graph: GraphClient,
  externalEventId: string,
  input: Partial<OutlookEventInput> & Pick<OutlookEventInput, 'allDay'>,
  changeKey: string | null,
) {
  const body: Record<string, unknown> = {}
  if (input.title !== undefined) body.subject = input.title
  if (input.description !== undefined) body.body = { contentType: 'text', content: input.description }
  if (input.location !== undefined) body.location = { displayName: input.location }
  if (input.startsAt !== undefined && input.endsAt !== undefined) {
    body.isAllDay = input.allDay
    body.start = toGraphDate(input.startsAt, input.allDay)
    body.end = toGraphDate(input.endsAt, input.allDay)
  }
  if (input.reminderMinutes !== undefined) {
    body.isReminderOn = input.reminderMinutes !== null
    if (input.reminderMinutes !== null) body.reminderMinutesBeforeStart = input.reminderMinutes
  }
  try {
    const { data } = await graph.request<GraphEvent>(`/me/events/${encodeURIComponent(externalEventId)}`, {
      method: 'PATCH',
      body,
      headers: { ...PREFER_UTC, ...(changeKey ? { 'If-Match': `W/"${changeKey}"` } : {}) },
    })
    return data!
  } catch (e) {
    if (e instanceof GraphError && e.status === 412) throw new WriteConflictError()
    throw e
  }
}

export async function deleteOutlookEvent(graph: GraphClient, externalEventId: string): Promise<void> {
  try {
    await graph.request(`/me/events/${encodeURIComponent(externalEventId)}`, { method: 'DELETE' })
  } catch (e) {
    if (e instanceof GraphError && e.status === 404) return // já excluído: idempotente
    throw e
  }
}
