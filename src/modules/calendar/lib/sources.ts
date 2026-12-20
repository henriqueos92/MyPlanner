import { OUTLOOK_WRITE_ENABLED } from '@/services/outlook/config'
import type {
  ConnectedAccountRow,
  EventRow,
  ExternalCalendarRow,
  ExternalEventRow,
  SourceMode,
} from '@/infrastructure/supabase/database.types'
import { PLANNER_COLOR } from './colors'
import { holidaysBetween, holidayTitle } from './holidays'
import type { Occurrence } from './occurrences'
import { deviceTimeZone } from './time'

export const PLANNER_SOURCE_ID = 'planner'
export const HOLIDAY_SOURCE_ID = 'feriados-br'
export const HOLIDAY_COLOR = '#B5775F'

export interface CalendarSource {
  id: string
  kind: 'planner' | 'outlook' | 'holiday'
  accountKind: 'personal' | 'work' | null
  label: string
  sublabel: string
  color: string
  /** Pode criar/editar eventos nesta origem. */
  canEdit: boolean
  account?: ConnectedAccountRow
  calendar?: ExternalCalendarRow
}

/** Evento da agenda: do My Planner ou importado do Outlook (com a origem preservada). */
export type CalendarEvent = EventRow & { external?: { row: ExternalEventRow; source: CalendarSource } }

export function buildSources(accounts: ConnectedAccountRow[], calendars: ExternalCalendarRow[], workspaceName: string): CalendarSource[] {
  const byId = new Map(accounts.map((a) => [a.id, a]))
  const sources: CalendarSource[] = [
    {
      id: PLANNER_SOURCE_ID,
      kind: 'planner',
      accountKind: null,
      label: 'My Planner',
      sublabel: workspaceName,
      color: PLANNER_COLOR,
      canEdit: true,
    },
  ]
  for (const cal of calendars) {
    const account = byId.get(cal.connected_account_id)
    if (!account || !cal.is_selected) continue
    sources.push({
      id: cal.id,
      kind: 'outlook',
      accountKind: account.account_kind,
      label: account.label || (account.account_kind === 'personal' ? 'Outlook pessoal' : 'Outlook corporativo'),
      sublabel: cal.name,
      color: cal.color,
      canEdit: OUTLOOK_WRITE_ENABLED && account.can_write && cal.can_edit && account.status !== 'needs_reauth',
      account,
      calendar: cal,
    })
  }
  sources.push({
    id: HOLIDAY_SOURCE_ID,
    kind: 'holiday',
    accountKind: null,
    label: 'Feriados nacionais',
    sublabel: 'Brasil',
    color: HOLIDAY_COLOR,
    canEdit: false,
  })
  return sources
}

export function isSourceVisible(mode: SourceMode, hidden: string[], source: Pick<CalendarSource, 'id' | 'kind' | 'accountKind'>): boolean {
  // Feriados aparecem em todos os modos; só somem se forem desmarcados na seleção personalizada.
  if (source.kind === 'holiday') return mode !== 'custom' || !hidden.includes(source.id)
  switch (mode) {
    case 'all':
      return true
    case 'planner':
      return source.kind === 'planner'
    case 'personal':
      return source.accountKind === 'personal'
    case 'work':
      return source.accountKind === 'work'
    case 'custom':
      return !hidden.includes(source.id)
  }
}

export function externalToCalendarEvent(row: ExternalEventRow, source: CalendarSource): CalendarEvent {
  return {
    id: row.id,
    workspace_id: '',
    title: row.title,
    description: row.description,
    location: row.location,
    starts_at: row.starts_at,
    ends_at: row.ends_at,
    all_day: row.all_day,
    // O fuso do Outlook pode vir no formato do Windows; exibimos no fuso do dispositivo.
    timezone: deviceTimeZone(),
    recurrence_rule: null,
    recurrence_exdates: [],
    // Ocorrências de séries do Outlook já vêm expandidas; marcamos só para exibição.
    recurrence_parent_id: row.series_master_id,
    original_start: null,
    category_id: null,
    color: source.color,
    reminder_minutes: [],
    attendees: row.attendees.map((a) => ({ name: a.name, email: a.email })),
    created_by: null,
    updated_by: null,
    created_at: row.created_at,
    updated_at: row.updated_at,
    version: row.version,
    deleted_at: row.deleted_at,
    external: { row, source },
  }
}

/** Feriados nacionais como eventos de dia inteiro, somente leitura (calculados no aparelho). */
export function holidayEvents(source: CalendarSource, fromYear: number, toYear: number): CalendarEvent[] {
  const stamp = new Date(Date.UTC(fromYear, 0, 1)).toISOString()
  return holidaysBetween(fromYear, toYear).map((h) => {
    const start = `${h.date}T00:00:00.000Z`
    const end = new Date(Date.parse(start) + 86_400_000).toISOString()
    const id = `holiday:${h.date}:${h.name}`
    const row: ExternalEventRow = {
      id,
      user_id: '',
      connected_account_id: '',
      external_calendar_id: source.id,
      provider: 'microsoft',
      external_event_id: id,
      series_master_id: null,
      ical_uid: null,
      event_type: 'holiday',
      title: holidayTitle(h),
      location: '',
      description: h.kind === 'optional' ? 'Ponto facultativo nacional: depende do empregador e da cidade.' : 'Feriado nacional.',
      starts_at: start,
      ends_at: end,
      all_day: true,
      timezone: 'UTC',
      is_cancelled: false,
      show_as: 'free',
      organizer: null,
      attendees: [],
      web_link: null,
      online_meeting_url: null,
      change_key: null,
      original_updated_at: null,
      sync_status: 'synced',
      created_at: stamp,
      updated_at: stamp,
      version: 1,
      deleted_at: null,
    }
    return externalToCalendarEvent(row, source)
  })
}

export function externalOf(o: Occurrence): CalendarEvent['external'] {
  return (o.event as CalendarEvent).external
}

export const SOURCE_MODE_LABEL: Record<SourceMode, string> = {
  all: 'Todas as agendas',
  personal: 'Somente pessoal',
  work: 'Somente corporativa',
  planner: 'Somente My Planner',
  custom: 'Seleção personalizada',
}
