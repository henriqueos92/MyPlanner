// Calendários por link (.ics): busca, leitura e gravação em external_events.
// Somente leitura — nada é enviado de volta ao Outlook/Google/iCloud.
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import { decryptSecret, encryptSecret } from '../microsoft/crypto.ts'
import type { ExternalEventFields } from '../microsoft/mapping.ts'
import { tokenKey, type AccountRow, type AccountSyncResult } from '../microsoft/runtime.ts'
import { FeedError, normalizeFeedUrl, parseIcs, type ParsedFeed } from './parse.ts'

const MAX_BYTES = 15 * 1024 * 1024
const DAY = 86_400_000

export function feedWindow(now = Date.now()): { from: Date; to: Date } {
  return { from: new Date(now - 60 * DAY), to: new Date(now + 400 * DAY) }
}

/**
 * Baixa o calendário. Redirecionamentos são seguidos manualmente para revalidar o host
 * a cada salto (o servidor só conversa com Outlook/Google/iCloud).
 */
export async function fetchFeed(
  url: string,
  cache: { etag?: string | null; lastModified?: string | null } = {},
): Promise<{ notModified: true } | { notModified: false; body: string; etag: string | null; lastModified: string | null }> {
  let current = normalizeFeedUrl(url)
  for (let hop = 0; hop < 4; hop++) {
    const headers: Record<string, string> = { accept: 'text/calendar, */*;q=0.5', 'user-agent': 'MyPlanner-Calendar/1.0' }
    if (cache.etag) headers['if-none-match'] = cache.etag
    if (cache.lastModified) headers['if-modified-since'] = cache.lastModified
    let res: Response
    try {
      res = await fetch(current, { headers, redirect: 'manual', signal: AbortSignal.timeout(25_000) })
    } catch {
      throw new FeedError('Não foi possível acessar o link do calendário. Tente de novo em instantes.')
    }
    if (res.status >= 300 && res.status < 400 && res.status !== 304) {
      const location = res.headers.get('location')
      if (!location) break
      current = normalizeFeedUrl(new URL(location, current).toString())
      continue
    }
    if (res.status === 304) return { notModified: true }
    if (res.status === 404 || res.status === 410)
      throw new FeedError('O link do calendário não existe mais (a publicação pode ter sido desfeita no Outlook). Gere um novo link e conecte de novo.')
    if (!res.ok) throw new FeedError(`O servidor do calendário respondeu com erro (${res.status}).`)
    const length = Number(res.headers.get('content-length') ?? 0)
    if (length > MAX_BYTES) throw new FeedError('O calendário é grande demais para importar.')
    const body = await res.text()
    if (body.length > MAX_BYTES) throw new FeedError('O calendário é grande demais para importar.')
    return { notModified: false, body, etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified') }
  }
  throw new FeedError('O link do calendário redirecionou demais.')
}

export async function saveFeedUrl(admin: SupabaseClient, accountId: string, url: string): Promise<void> {
  const { error } = await admin.rpc('ics_feed_put', { p_account_id: accountId, p_url_enc: await encryptSecret(await tokenKey(), url, accountId) })
  if (error) throw new Error(error.message)
}

const COMPARED: (keyof ExternalEventFields)[] = [
  'title', 'location', 'description', 'starts_at', 'ends_at', 'all_day', 'is_cancelled', 'show_as', 'online_meeting_url', 'event_type', 'series_master_id',
]

function same(a: Record<string, unknown>, b: ExternalEventFields): boolean {
  return COMPARED.every((k) => {
    const x = a[k]
    const y = b[k]
    if (k === 'starts_at' || k === 'ends_at') return Date.parse(String(x)) === Date.parse(String(y))
    return (x ?? null) === (y ?? null)
  })
}

/**
 * Grava o resultado da leitura: insere/atualiza SÓ o que mudou (evita que todos os
 * aparelhos baixem tudo de novo) e marca como excluído o que sumiu do calendário.
 */
export async function storeFeed(admin: SupabaseClient, account: AccountRow, calendarId: string, feed: ParsedFeed) {
  const existing = new Map<string, Record<string, unknown>>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from('external_events')
      .select(['external_event_id', ...COMPARED].join(','))
      .eq('external_calendar_id', calendarId)
      .is('deleted_at', null)
      .range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const row of (data ?? []) as unknown as Record<string, unknown>[]) existing.set(String(row.external_event_id), row)
    if (!data || data.length < 1000) break
  }

  const changed = feed.events.filter((e) => {
    const row = existing.get(e.external_event_id)
    return !row || !same(row, e)
  })
  for (let i = 0; i < changed.length; i += 500) {
    const rows = changed.slice(i, i + 500).map((e) => ({
      ...e,
      user_id: account.user_id,
      connected_account_id: account.id,
      external_calendar_id: calendarId,
      provider: 'ics',
      sync_status: 'synced',
      deleted_at: null,
    }))
    const { error } = await admin.from('external_events').upsert(rows, { onConflict: 'external_calendar_id,external_event_id' })
    if (error) throw new Error(error.message)
  }

  const seen = new Set(feed.events.map((e) => e.external_event_id))
  const gone = [...existing.keys()].filter((id) => !seen.has(id))
  for (let i = 0; i < gone.length; i += 200) {
    const { error } = await admin
      .from('external_events')
      .update({ deleted_at: new Date().toISOString() })
      .eq('external_calendar_id', calendarId)
      .in('external_event_id', gone.slice(i, i + 200))
      .is('deleted_at', null)
    if (error) throw new Error(error.message)
  }
  return { upserted: changed.length, deleted: gone.length }
}

/** Sincroniza uma conta de link (.ics). Mesmo formato de resultado da Microsoft. */
export async function syncIcsAccount(admin: SupabaseClient, account: AccountRow): Promise<AccountSyncResult> {
  const result: AccountSyncResult = { accountId: account.id, ok: true, calendars: [] }
  const { data: calendars } = await admin.from('external_calendars').select('id').eq('connected_account_id', account.id).limit(1)
  const calendarId = (calendars?.[0]?.id as string | undefined) ?? null
  try {
    if (!calendarId) throw new Error('Calendário não encontrado para esta conta.')
    const { data, error } = await admin.rpc('ics_feed_get', { p_account_id: account.id })
    if (error) throw new Error(error.message)
    const feedRow = (data as { url_enc: string; etag: string | null; last_modified: string | null }[])[0]
    if (!feedRow) throw new Error('Link do calendário não encontrado. Conecte de novo.')
    await admin.from('external_calendars').update({ sync_status: 'syncing' }).eq('id', calendarId)
    const url = await decryptSecret(await tokenKey(), feedRow.url_enc, account.id)
    const fetched = await fetchFeed(url, { etag: feedRow.etag, lastModified: feedRow.last_modified })
    let stats = { upserted: 0, deleted: 0 }
    if (!fetched.notModified) {
      const { from, to } = feedWindow()
      stats = await storeFeed(admin, account, calendarId, parseIcs(fetched.body, from, to))
      await admin.rpc('ics_feed_meta_put', { p_account_id: account.id, p_etag: fetched.etag, p_last_modified: fetched.lastModified })
    }
    result.calendars.push({ id: calendarId, complete: true, ...stats })
    const now = new Date().toISOString()
    await admin.from('external_calendars').update({ sync_status: 'ok', sync_error: null, last_synced_at: now }).eq('id', calendarId)
    await admin.from('connected_accounts').update({ last_synced_at: now, status: 'active', last_error: null }).eq('id', account.id)
  } catch (e) {
    result.ok = false
    result.error = e instanceof Error ? e.message.slice(0, 500) : 'Erro desconhecido'
    if (calendarId) await admin.from('external_calendars').update({ sync_status: 'error', sync_error: result.error }).eq('id', calendarId)
    await admin.from('connected_accounts').update({ status: 'error', last_error: result.error }).eq('id', account.id)
  }
  return result
}
