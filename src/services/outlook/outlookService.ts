import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import { getSupabase } from '@/infrastructure/supabase/client'
import type { AccountKind, ConnectedAccountRow, ExternalCalendarRow, ExternalEventRow, SourceMode } from '@/infrastructure/supabase/database.types'
import { AppError, toAppError, unwrap } from '@/infrastructure/supabase/errors'
import { readFunctionError } from '@/infrastructure/supabase/functionErrors'
import { requestSync } from '@/infrastructure/sync/runtime'
import { SyncQueue } from '@/infrastructure/sync/SyncQueue'

async function invoke<T>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await getSupabase().functions.invoke<T>(name, { body })
  if (error) {
    const { status, message } = await readFunctionError(error)
    if (status === 404 || (status === null && navigator.onLine)) {
      throw new AppError('A conexão de calendários ainda não foi publicada no servidor.')
    }
    if (status === null) throw new AppError('Sem conexão. Tente novamente quando estiver online.')
    throw new AppError(message ?? toAppError(error).message)
  }
  return data as T
}

export interface OutlookEventInput {
  title: string
  description: string
  location: string
  allDay: boolean
  startsAt: string
  endsAt: string
  recurrenceRule?: string | null
  reminderMinutes?: number | null
}

export const CONNECT_ERRORS: Record<string, string> = {
  denied: 'A conexão foi cancelada ou o consentimento foi negado.',
  admin_consent:
    'Sua organização exige aprovação de um administrador para conectar este aplicativo. Peça ao TI para conceder consentimento ao My Planner (permissões: Calendars.Read ou Calendars.ReadWrite).',
  expired: 'A solicitação de conexão expirou. Tente novamente.',
  failed: 'Não foi possível conectar a conta Microsoft. Tente novamente.',
}

export const outlookService = {
  /** Inicia o OAuth: o navegador vai para a Microsoft e volta para o app. */
  async connect(p: { kind: AccountKind; label: string; write: boolean; loginHint?: string }): Promise<void> {
    const { url } = await invoke<{ url: string }>('microsoft-auth', {
      account_kind: p.kind,
      label: p.label,
      write: p.write,
      login_hint: p.loginHint,
      return_path: '/configuracoes/contas',
    })
    if (!url?.startsWith('https://login.microsoftonline.com/')) throw new AppError('Resposta de autenticação inválida.')
    window.location.assign(url)
  },

  /** Conecta um calendário pelo link publicado (.ics) — somente leitura. */
  async connectFeed(p: { url: string; kind: AccountKind; label: string }): Promise<{ name: string; events: number; truncated: boolean }> {
    const result = await invoke<{ name: string; events: number; truncated: boolean }>('ics-connect', {
      url: p.url.trim(),
      account_kind: p.kind,
      label: p.label.trim(),
    })
    await requestSync()
    return result
  },

  async syncNow(p: { accountId?: string; refreshCalendars?: boolean } = {}) {
    const result = await invoke<{ results: { accountId: string; ok: boolean; error?: string }[] }>('outlook-sync', {
      account_id: p.accountId,
      refresh_calendars: p.refreshCalendars ?? false,
    })
    await requestSync()
    return result.results
  },

  async disconnect(accountId: string): Promise<void> {
    await invoke('outlook-disconnect', { account_id: accountId })
    if (hasLocalDb()) {
      const db = getLocalDb()
      await db.transaction('rw', db.accounts, db.externalCalendars, db.externalEvents, async () => {
        await db.externalEvents.where('connected_account_id').equals(accountId).delete()
        await db.externalCalendars.where('connected_account_id').equals(accountId).delete()
        await db.accounts.delete(accountId)
      })
    }
    void requestSync()
  },

  async updateAccount(id: string, patch: Partial<Pick<ConnectedAccountRow, 'label' | 'account_kind' | 'color'>>) {
    const rows = unwrap(await getSupabase().from('connected_accounts').update(patch).eq('id', id).select('*'))
    if (hasLocalDb() && rows[0]) await getLocalDb().accounts.put(rows[0])
  },

  async updateCalendar(id: string, patch: Partial<Pick<ExternalCalendarRow, 'color' | 'is_selected'>>) {
    const rows = unwrap(await getSupabase().from('external_calendars').update(patch).eq('id', id).select('*'))
    if (hasLocalDb() && rows[0]) await getLocalDb().externalCalendars.put(rows[0])
    if (patch.is_selected) void this.syncNow({ accountId: rows[0]?.connected_account_id }).catch(() => undefined)
  },

  async savePreferences(userId: string, prefs: { source_mode: SourceMode; hidden_source_ids: string[] }) {
    const sb = getSupabase()
    const updated = unwrap(await sb.from('calendar_preferences').update(prefs).eq('user_id', userId).select('user_id'))
    if (!updated.length) unwrap(await sb.from('calendar_preferences').insert({ user_id: userId, ...prefs }).select('user_id'))
  },

  async loadPreferences() {
    const { data } = await getSupabase().from('calendar_preferences').select('*').maybeSingle()
    return data
  },

  // ---------- Escrita (offline-first via outbox) ----------

  /** Cria no Outlook: aparece na hora como pendente e é enviado quando houver conexão. */
  async createEvent(calendar: ExternalCalendarRow, input: OutlookEventInput): Promise<void> {
    const db = getLocalDb()
    const id = crypto.randomUUID()
    const now = new Date().toISOString()
    const optimistic: ExternalEventRow = {
      id,
      user_id: db.userId,
      connected_account_id: calendar.connected_account_id,
      external_calendar_id: calendar.id,
      provider: 'microsoft',
      external_event_id: `pending:${id}`,
      series_master_id: input.recurrenceRule ? `pending:${id}` : null,
      ical_uid: null,
      event_type: 'singleInstance',
      title: input.title,
      location: input.location,
      description: input.description,
      starts_at: input.startsAt,
      ends_at: input.endsAt,
      all_day: input.allDay,
      timezone: 'UTC',
      is_cancelled: false,
      show_as: 'busy',
      organizer: null,
      attendees: [],
      web_link: null,
      online_meeting_url: null,
      change_key: null,
      original_updated_at: null,
      sync_status: 'pending',
      created_at: now,
      updated_at: now,
      version: 1,
      deleted_at: null,
    }
    const queue = new SyncQueue(db)
    await db.transaction('rw', db.externalEvents, db.outbox, async () => {
      await db.externalEvents.add(optimistic)
      await queue.enqueue({
        entityId: id,
        entityType: 'outlook_event',
        operationType: 'create',
        payload: { action: 'create', calendar_id: calendar.id, input },
      })
    })
    void requestSync()
  },

  async updateEvent(event: ExternalEventRow, input: OutlookEventInput, scope: 'this' | 'series'): Promise<void> {
    const db = getLocalDb()
    const queue = new SyncQueue(db)
    await db.transaction('rw', db.externalEvents, db.outbox, async () => {
      await db.externalEvents.put({
        ...event,
        title: input.title,
        description: input.description,
        location: input.location,
        all_day: input.allDay,
        starts_at: input.startsAt,
        ends_at: input.endsAt,
        sync_status: 'pending',
      })
      await queue.enqueue({
        entityId: event.id,
        entityType: 'outlook_event',
        operationType: 'update',
        payload: { action: 'update', event_id: event.id, scope, input },
      })
    })
    void requestSync()
  },

  async deleteEvent(event: ExternalEventRow, scope: 'this' | 'series'): Promise<void> {
    const db = getLocalDb()
    const queue = new SyncQueue(db)
    const now = new Date().toISOString()
    await db.transaction('rw', db.externalEvents, db.outbox, async () => {
      if (scope === 'series' && event.series_master_id) {
        await db.externalEvents
          .where('external_calendar_id')
          .equals(event.external_calendar_id)
          .filter((e) => e.series_master_id === event.series_master_id)
          .modify({ deleted_at: now, sync_status: 'pending' })
      } else {
        await db.externalEvents.update(event.id, { deleted_at: now, sync_status: 'pending' })
      }
      await queue.enqueue({
        entityId: event.id,
        entityType: 'outlook_event',
        operationType: 'delete',
        payload: { action: 'delete', event_id: event.id, scope },
      })
    })
    void requestSync()
  },
}
