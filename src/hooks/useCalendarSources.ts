import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { ConnectedAccountRow, ExternalCalendarRow, ExternalEventRow } from '@/infrastructure/supabase/database.types'
import {
  buildSources,
  externalToCalendarEvent,
  holidayEvents,
  isSourceVisible,
  PLANNER_SOURCE_ID,
  type CalendarEvent,
  type CalendarSource,
} from '@/modules/calendar/lib/sources'
import { useCalendarPrefs } from '@/stores/calendarPrefsStore'

const EMPTY: never[] = []
/** Ano em que o app abriu: feriados de 5 anos antes a 10 anos depois. */
const THIS_YEAR = new Date().getFullYear()

export function useOutlookAccounts(): { accounts: ConnectedAccountRow[]; calendars: ExternalCalendarRow[] } {
  const accounts = useLiveQuery(async () => (hasLocalDb() ? getLocalDb().accounts.toArray() : EMPTY), []) ?? EMPTY
  const calendars = useLiveQuery(async () => (hasLocalDb() ? getLocalDb().externalCalendars.toArray() : EMPTY), []) ?? EMPTY
  return { accounts, calendars }
}

/**
 * Origens da agenda e eventos do Outlook visíveis segundo o filtro de origens.
 * Desmarcar uma origem só a oculta da visualização — nada é excluído.
 */
export function useCalendarSources(workspaceName: string) {
  const { accounts, calendars } = useOutlookAccounts()
  const { sourceMode, hiddenSourceIds } = useCalendarPrefs()
  const externalRows =
    useLiveQuery(async () => (hasLocalDb() ? (await getLocalDb().externalEvents.toArray()).filter((e) => !e.deleted_at && !e.is_cancelled) : EMPTY), []) ??
    (EMPTY as ExternalEventRow[])

  return useMemo(() => {
    const sources = buildSources(accounts, calendars, workspaceName)
    const visible = sources.filter((s) => isSourceVisible(sourceMode, hiddenSourceIds, s))
    const visibleById = new Map(visible.map((s) => [s.id, s]))
    const externalEvents: CalendarEvent[] = []
    for (const row of externalRows) {
      const source = visibleById.get(row.external_calendar_id)
      if (source) externalEvents.push(externalToCalendarEvent(row, source))
    }
    const holidaySource = visible.find((s) => s.kind === 'holiday')
    if (holidaySource) {
      externalEvents.push(...holidayEvents(holidaySource, THIS_YEAR - 5, THIS_YEAR + 10))
    }
    const sourceById = new Map<string, CalendarSource>(sources.map((s) => [s.id, s]))
    return {
      sources,
      visibleSources: visible,
      plannerVisible: visibleById.has(PLANNER_SOURCE_ID),
      externalEvents,
      sourceById,
      accounts,
      writableCalendars: sources.filter((s) => s.kind === 'outlook' && s.canEdit),
    }
  }, [accounts, calendars, workspaceName, sourceMode, hiddenSourceIds, externalRows])
}
