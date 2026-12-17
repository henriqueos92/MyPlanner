import { OUTLOOK_WRITE_ENABLED } from '@/services/outlook/config'
import type {
  ConnectedAccountRow,
  EventRow,
  ExternalCalendarRow,
  ExternalEventRow,
  SourceMode,
} from '@/infrastructure/supabase/database.types'
import { PLANNER_COLOR } from './colors'
import type { Occurrence } from './occurrences'
import { deviceTimeZone } from './time'

export const PLANNER_SOURCE_ID = 'planner'

export interface CalendarSource {
  id: string
  kind: 'planner' | 'outlook'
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
  return sources
}

export function isSourceVisible(mode: SourceMode, hidden: string[], source: Pick<CalendarSource, 'id' | 'kind' | 'accountKind'>): boolean {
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
