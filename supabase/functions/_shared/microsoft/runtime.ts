// Integração das Edge Functions (Deno) com Supabase + Microsoft.
// Este arquivo usa APIs do Deno e do supabase-js; a lógica testável fica nos módulos vizinhos.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { decryptSecret, encryptSecret, importTokenKey } from './crypto.ts'
import { syncCalendar, type SyncState, type SyncStore } from './delta.ts'
import { GraphClient } from './graph.ts'
import { graphEventToFields, outlookColorToHex, type ExternalEventFields, type GraphEvent } from './mapping.ts'
import { OAuthError, refreshAccessToken, type OAuthConfig, type TokenSet } from './oauth.ts'
import { createSubscription, renewSubscription } from './subscriptions.ts'
import { randomToken } from './crypto.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

export function env(name: string, fallback?: string): string {
  const v = Deno.env.get(name) ?? fallback
  if (!v) throw new Error(`Variável de ambiente ausente: ${name}`)
  return v
}

/**
 * Escrita no Outlook. Desligada por padrão: o My Planner só LÊ os calendários e nada criado no
 * planner vai para o Outlook. Para habilitar (não recomendado), defina OUTLOOK_ALLOW_WRITE=on.
 */
export function outlookWriteAllowed(): boolean {
  return Deno.env.get('OUTLOOK_ALLOW_WRITE') === 'on'
}

export function appUrl(): string {
  return env('APP_URL').replace(/\/$/, '')
}

export function oauthConfig(): OAuthConfig {
  return {
    clientId: env('MS_CLIENT_ID'),
    clientSecret: env('MS_CLIENT_SECRET'),
    tenant: env('MS_TENANT', 'common'),
    redirectUri: `${env('SUPABASE_URL')}/functions/v1/microsoft-callback`,
  }
}

export function adminClient(): SupabaseClient {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })
}

/** Usuário autenticado a partir do JWT do app (ou null). */
export async function authenticatedUser(req: Request): Promise<{ id: string; email?: string } | null> {
  const authorization = req.headers.get('Authorization')
  if (!authorization) return null
  const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const { data, error } = await client.auth.getUser()
  return error || !data.user ? null : { id: data.user.id, email: data.user.email }
}

export function runInBackground(p: Promise<unknown>): void {
  const guarded = p.catch((e) => console.error('tarefa em segundo plano falhou', e))
  if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(guarded)
}

let keyPromise: Promise<CryptoKey> | null = null
export function tokenKey(): Promise<CryptoKey> {
  keyPromise ??= importTokenKey(env('TOKEN_ENCRYPTION_KEY'))
  return keyPromise
}

export interface AccountRow {
  id: string
  user_id: string
  /** 'microsoft' (integração oficial) ou 'ics' (link publicado, somente leitura). */
  provider?: string
  email: string
  label: string
  account_kind: 'personal' | 'work'
  scopes: string[]
  can_write: boolean
  status: string
}

export async function saveTokens(admin: SupabaseClient, accountId: string, tokens: TokenSet, previousRefresh?: string) {
  const key = await tokenKey()
  const refresh = tokens.refreshToken ?? previousRefresh
  if (!refresh) throw new Error('A Microsoft não devolveu refresh token (offline_access).')
  const { error } = await admin.rpc('ms_tokens_put', {
    p_account_id: accountId,
    p_refresh_enc: await encryptSecret(key, refresh, accountId),
    p_access_enc: await encryptSecret(key, tokens.accessToken, accountId),
    p_access_expires_at: tokens.expiresAt.toISOString(),
  })
  if (error) throw new Error(error.message)
}

/** Fornece access tokens válidos, renovando com o refresh token quando necessário. */
export function tokenProvider(admin: SupabaseClient, account: AccountRow) {
  let cached: { token: string; expiresAt: number } | null = null
  return async (force = false): Promise<string> => {
    if (!force && cached && cached.expiresAt - Date.now() > 120_000) return cached.token
    const key = await tokenKey()
    const { data, error } = await admin.rpc('ms_tokens_get', { p_account_id: account.id })
    if (error) throw new Error(error.message)
    const row = (data as { refresh_token_enc: string; access_token_enc: string | null; access_expires_at: string | null }[])[0]
    if (!row) throw new OAuthError('invalid_grant', 'Tokens ausentes; reconecte a conta.')
    if (!force && row.access_token_enc && row.access_expires_at && new Date(row.access_expires_at).getTime() - Date.now() > 120_000) {
      cached = { token: await decryptSecret(key, row.access_token_enc, account.id), expiresAt: new Date(row.access_expires_at).getTime() }
      return cached.token
    }
    const refresh = await decryptSecret(key, row.refresh_token_enc, account.id)
    try {
      const tokens = await refreshAccessToken(fetch, oauthConfig(), refresh, account.scopes)
      await saveTokens(admin, account.id, tokens, refresh)
      cached = { token: tokens.accessToken, expiresAt: tokens.expiresAt.getTime() }
      return tokens.accessToken
    } catch (e) {
      if (e instanceof OAuthError && e.needsReauth) {
        await admin.from('connected_accounts').update({ status: 'needs_reauth', last_error: 'Reconecte a conta para continuar sincronizando.' }).eq('id', account.id)
      }
      throw e
    }
  }
}

export function graphFor(admin: SupabaseClient, account: AccountRow): GraphClient {
  return new GraphClient({ fetch, getAccessToken: tokenProvider(admin, account) })
}

export function supabaseSyncStore(admin: SupabaseClient, account: AccountRow): SyncStore {
  return {
    async getState(calendarId) {
      const { data, error } = await admin.rpc('ms_sync_state_get', { p_calendar_id: calendarId })
      if (error) throw new Error(error.message)
      return ((data as SyncState[])[0] ?? null)
    },
    async saveState(calendarId, patch) {
      const { error } = await admin.rpc('ms_sync_state_put', { p_calendar_id: calendarId, p_state: patch })
      if (error) throw new Error(error.message)
    },
    async upsertEvents(calendarId, events: ExternalEventFields[]) {
      const rows = events.map((e) => ({
        ...e,
        user_id: account.user_id,
        connected_account_id: account.id,
        external_calendar_id: calendarId,
        provider: 'microsoft',
        sync_status: 'synced',
        deleted_at: null,
      }))
      const { error } = await admin.from('external_events').upsert(rows, { onConflict: 'external_calendar_id,external_event_id' })
      if (error) throw new Error(error.message)
    },
    async markDeleted(calendarId, ids) {
      const { error } = await admin
        .from('external_events')
        .update({ deleted_at: new Date().toISOString() })
        .eq('external_calendar_id', calendarId)
        .in('external_event_id', ids)
        .is('deleted_at', null)
      if (error) throw new Error(error.message)
    },
    async deleteNotSeenSince(calendarId, since) {
      const { data, error } = await admin
        .from('external_events')
        .update({ deleted_at: new Date().toISOString() })
        .eq('external_calendar_id', calendarId)
        .lt('updated_at', since)
        .is('deleted_at', null)
        .select('id')
      if (error) throw new Error(error.message)
      return data?.length ?? 0
    },
  }
}

interface GraphCalendar {
  id: string
  name: string
  color?: string
  hexColor?: string
  canEdit?: boolean
  isDefaultCalendar?: boolean
  owner?: { address?: string }
}

/** Atualiza a lista de calendários da conta, preservando escolhas do usuário (cor, seleção). */
export async function refreshCalendars(admin: SupabaseClient, account: AccountRow, graph: GraphClient) {
  const { data } = await graph.request<{ value: GraphCalendar[] }>('/me/calendars?$top=100')
  const remote = data?.value ?? []
  const { data: existing } = await admin.from('external_calendars').select('id, external_calendar_id').eq('connected_account_id', account.id)
  const byExternal = new Map((existing ?? []).map((c) => [c.external_calendar_id as string, c.id as string]))

  for (const cal of remote) {
    const common = {
      name: cal.name,
      provider_color: cal.hexColor ?? cal.color ?? null,
      owner_email: cal.owner?.address ?? '',
      is_default: !!cal.isDefaultCalendar,
      can_edit: !!cal.canEdit && account.can_write,
    }
    const id = byExternal.get(cal.id)
    if (id) {
      await admin.from('external_calendars').update(common).eq('id', id)
      byExternal.delete(cal.id)
    } else {
      await admin.from('external_calendars').insert({
        ...common,
        user_id: account.user_id,
        connected_account_id: account.id,
        external_calendar_id: cal.id,
        color: outlookColorToHex(cal.color, cal.hexColor),
        // Por padrão mostra todos os calendários da própria conta (principal, aniversários, feriados…);
        // calendários compartilhados por outras pessoas começam desmarcados.
        is_selected: !!cal.isDefaultCalendar || !cal.owner?.address || cal.owner.address.toLowerCase() === account.email.toLowerCase(),
      })
    }
  }
  // Calendários removidos no Outlook: remove localmente (cascata nos eventos).
  const removed = [...byExternal.values()]
  if (removed.length) await admin.from('external_calendars').delete().in('id', removed)
}

/** Garante assinatura de webhook ativa (opcional: OUTLOOK_WEBHOOKS=on). */
async function ensureSubscription(admin: SupabaseClient, graph: GraphClient, calendarId: string, externalId: string) {
  if (Deno.env.get('OUTLOOK_WEBHOOKS') !== 'on') return
  const { data } = await admin.rpc('ms_sync_state_get', { p_calendar_id: calendarId })
  const state = (data as { subscription_id: string | null; subscription_expires_at: string | null }[])[0]
  const soon = Date.now() + 24 * 3600_000
  if (state?.subscription_id && state.subscription_expires_at && new Date(state.subscription_expires_at).getTime() > soon) return
  try {
    if (state?.subscription_id) {
      const renewed = await renewSubscription(graph, state.subscription_id)
      await admin.rpc('ms_sync_state_put', { p_calendar_id: calendarId, p_state: { subscription_expires_at: renewed.expirationDateTime } })
      return
    }
  } catch {
    // não renovável: cria outra
  }
  const clientState = randomToken(24)
  const sub = await createSubscription(graph, {
    externalCalendarId: externalId,
    notificationUrl: `${env('SUPABASE_URL')}/functions/v1/outlook-webhook`,
    clientState,
  })
  await admin.rpc('ms_sync_state_put', {
    p_calendar_id: calendarId,
    p_state: { subscription_id: sub.id, subscription_expires_at: sub.expirationDateTime, client_state: clientState },
  })
}

export interface AccountSyncResult {
  accountId: string
  ok: boolean
  error?: string
  calendars: { id: string; complete: boolean; upserted: number; deleted: number }[]
}

export async function syncAccount(
  admin: SupabaseClient,
  account: AccountRow,
  opts: { deadline: number; refreshCalendarList?: boolean; onlyCalendarId?: string },
): Promise<AccountSyncResult> {
  const result: AccountSyncResult = { accountId: account.id, ok: true, calendars: [] }
  const graph = graphFor(admin, account)
  try {
    if (opts.refreshCalendarList) await refreshCalendars(admin, account, graph)
    let query = admin.from('external_calendars').select('id, external_calendar_id').eq('connected_account_id', account.id).eq('is_selected', true)
    if (opts.onlyCalendarId) query = query.eq('id', opts.onlyCalendarId)
    const { data: calendars } = await query
    for (const cal of calendars ?? []) {
      if (Date.now() > opts.deadline) break
      await admin.from('external_calendars').update({ sync_status: 'syncing' }).eq('id', cal.id)
      try {
        const r = await syncCalendar({
          graph,
          store: supabaseSyncStore(admin, account),
          calendarId: cal.id as string,
          externalCalendarId: cal.external_calendar_id as string,
          deadline: opts.deadline,
        })
        result.calendars.push({ id: cal.id as string, complete: r.complete, upserted: r.upserted, deleted: r.deleted })
        await admin
          .from('external_calendars')
          .update({ sync_status: r.complete ? 'ok' : 'idle', sync_error: null, last_synced_at: new Date().toISOString() })
          .eq('id', cal.id)
        await ensureSubscription(admin, graph, cal.id as string, cal.external_calendar_id as string).catch(() => undefined)
      } catch (e) {
        await admin.from('external_calendars').update({ sync_status: 'error', sync_error: errorText(e) }).eq('id', cal.id)
        throw e
      }
    }
    await admin.from('connected_accounts').update({ last_synced_at: new Date().toISOString(), status: 'active', last_error: null }).eq('id', account.id)
  } catch (e) {
    result.ok = false
    result.error = errorText(e)
    if (!(e instanceof OAuthError && e.needsReauth)) {
      await admin.from('connected_accounts').update({ status: 'error', last_error: result.error }).eq('id', account.id)
    }
  }
  return result
}

export function errorText(e: unknown): string {
  if (e instanceof OAuthError) return e.needsReauth ? 'Reconecte a conta para continuar sincronizando.' : e.description
  return e instanceof Error ? e.message.slice(0, 500) : 'Erro desconhecido'
}

export function eventRowFromGraph(account: AccountRow, calendarId: string, e: GraphEvent) {
  return {
    ...graphEventToFields(e),
    user_id: account.user_id,
    connected_account_id: account.id,
    external_calendar_id: calendarId,
    provider: 'microsoft',
    sync_status: 'synced',
    deleted_at: null,
  }
}

export async function loadAccount(admin: SupabaseClient, accountId: string, userId?: string): Promise<AccountRow | null> {
  let q = admin.from('connected_accounts').select('id, user_id, provider, email, label, account_kind, scopes, can_write, status').eq('id', accountId)
  if (userId) q = q.eq('user_id', userId)
  const { data } = await q.maybeSingle()
  return (data as AccountRow | null) ?? null
}
