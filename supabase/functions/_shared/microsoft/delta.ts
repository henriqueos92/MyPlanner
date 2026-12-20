// Sincronização incremental por Delta Query (calendarView/delta).

import { GraphError, type GraphClient } from './graph.ts'
import { graphEventToFields, type ExternalEventFields, type GraphEvent } from './mapping.ts'

export interface SyncState {
  delta_link: string | null
  next_link: string | null
  window_start: string | null
  window_end: string | null
  full_sync_started_at: string | null
}

/** Persistência usada pela sincronização (implementada com Supabase nas Edge Functions). */
export interface SyncStore {
  getState(calendarId: string): Promise<SyncState | null>
  saveState(calendarId: string, patch: Partial<SyncState>): Promise<void>
  upsertEvents(calendarId: string, events: ExternalEventFields[]): Promise<void>
  markDeleted(calendarId: string, externalEventIds: string[]): Promise<void>
  /** Exclui (logicamente) eventos não vistos desde `since` — conclusão de uma sincronização completa. */
  deleteNotSeenSince(calendarId: string, since: string): Promise<number>
}

export interface SyncOptions {
  graph: GraphClient
  store: SyncStore
  calendarId: string
  externalCalendarId: string
  now?: Date
  /** Interrompe com segurança (salvando next_link) quando ultrapassado. */
  deadline?: number
  pastDays?: number
  futureDays?: number
  /** Desloca a janela quando o início fica mais antigo que isto (dias). */
  rewindowAfterDays?: number
}

export interface SyncResult {
  complete: boolean
  fullSync: boolean
  upserted: number
  deleted: number
  pages: number
}

const PREFER = 'odata.maxpagesize=100, outlook.timezone="UTC"'
const DAY = 86_400_000

interface DeltaPage {
  value?: GraphEvent[]
  '@odata.nextLink'?: string
  '@odata.deltaLink'?: string
}

export function initialDeltaUrl(externalCalendarId: string, start: Date, end: Date): string {
  const params = new URLSearchParams({ startDateTime: start.toISOString(), endDateTime: end.toISOString() })
  return `/me/calendars/${encodeURIComponent(externalCalendarId)}/calendarView/delta?${params}`
}

export async function syncCalendar(opts: SyncOptions): Promise<SyncResult> {
  const { graph, store, calendarId, externalCalendarId } = opts
  const now = opts.now ?? new Date()
  const pastDays = opts.pastDays ?? 90
  const futureDays = opts.futureDays ?? 365
  const rewindowAfter = opts.rewindowAfterDays ?? 30
  const result: SyncResult = { complete: false, fullSync: false, upserted: 0, deleted: 0, pages: 0 }

  let state = (await store.getState(calendarId)) ?? {
    delta_link: null,
    next_link: null,
    window_start: null,
    window_end: null,
    full_sync_started_at: null,
  }

  const windowStale =
    !state.window_start || now.getTime() - new Date(state.window_start).getTime() > (pastDays + rewindowAfter) * DAY

  const startFull = async () => {
    const start = new Date(now.getTime() - pastDays * DAY)
    const end = new Date(now.getTime() + futureDays * DAY)
    state = {
      delta_link: null,
      next_link: initialDeltaUrl(externalCalendarId, start, end),
      window_start: start.toISOString(),
      window_end: end.toISOString(),
      full_sync_started_at: now.toISOString(),
    }
    await store.saveState(calendarId, state)
  }

  if (!state.next_link && (!state.delta_link || windowStale)) await startFull()
  result.fullSync = !!state.full_sync_started_at

  let url = state.next_link ?? state.delta_link!
  let resetCount = 0

  for (;;) {
    let page: DeltaPage
    try {
      page = (await graph.request<DeltaPage>(url, { headers: { Prefer: PREFER } })).data ?? {}
    } catch (e) {
      // 410: o estado do delta expirou na Microsoft → recomeça uma sincronização completa.
      if (e instanceof GraphError && (e.status === 410 || e.code === 'syncStateNotFound') && resetCount === 0) {
        resetCount++
        await startFull()
        result.fullSync = true
        url = state.next_link!
        continue
      }
      throw e
    }
    result.pages++

    const removed: string[] = []
    const upserts: ExternalEventFields[] = []
    for (const item of page.value ?? []) {
      if (item['@removed']) removed.push(item.id)
      else if (item.type === 'seriesMaster') continue // calendarView já traz as ocorrências
      else {
        try {
          upserts.push(graphEventToFields(item))
        } catch {
          // evento malformado: ignora sem interromper a sincronização
        }
      }
    }
    if (upserts.length) await store.upsertEvents(calendarId, upserts)
    if (removed.length) await store.markDeleted(calendarId, removed)
    result.upserted += upserts.length
    result.deleted += removed.length

    if (page['@odata.nextLink']) {
      url = page['@odata.nextLink']
      if (opts.deadline !== undefined && Date.now() > opts.deadline) {
        await store.saveState(calendarId, { next_link: url })
        return result // retoma na próxima execução
      }
      continue
    }

    if (page['@odata.deltaLink']) {
      if (state.full_sync_started_at) {
        result.deleted += await store.deleteNotSeenSince(calendarId, state.full_sync_started_at)
      }
      await store.saveState(calendarId, { delta_link: page['@odata.deltaLink'], next_link: null, full_sync_started_at: null })
      result.complete = true
      return result
    }

    throw new GraphError(500, 'invalidDeltaPage', 'Resposta da Graph sem nextLink nem deltaLink')
  }
}
