// Conecta um calendário pelo link publicado (.ics) — somente leitura.
// O link é validado, lido e guardado cifrado; os eventos entram em external_events.
import { corsHeaders, json } from '../_shared/http.ts'
import { FeedError, normalizeFeedUrl, parseIcs } from '../_shared/ics/parse.ts'
import { feedWindow, fetchFeed, saveFeedUrl, storeFeed } from '../_shared/ics/runtime.ts'
import { adminClient, authenticatedUser, type AccountRow } from '../_shared/microsoft/runtime.ts'

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json(req, { error: 'Não autenticado' }, 401)

  const body = (await req.json().catch(() => ({}))) as { url?: unknown; account_kind?: unknown; label?: unknown }
  const kind = body.account_kind === 'work' ? 'work' : 'personal'
  const label = typeof body.label === 'string' ? body.label.trim().slice(0, 60) : ''

  let url: string
  let feed
  let fetched
  try {
    url = normalizeFeedUrl(typeof body.url === 'string' ? body.url : '')
    fetched = await fetchFeed(url)
    if (fetched.notModified) throw new FeedError('Resposta inesperada do servidor do calendário.')
    const { from, to } = feedWindow()
    feed = parseIcs(fetched.body, from, to)
  } catch (e) {
    if (e instanceof FeedError) return json(req, { error: e.message }, 400)
    console.error('ics-connect', e)
    return json(req, { error: 'Não foi possível ler o calendário.' }, 500)
  }

  const admin = adminClient()
  const providerAccountId = await sha256Hex(url)
  const { data: existing } = await admin
    .from('connected_accounts')
    .select('id')
    .eq('user_id', user.id)
    .eq('provider', 'ics')
    .eq('provider_account_id', providerAccountId)
    .maybeSingle()
  if (existing) return json(req, { error: 'Este calendário já está conectado.' }, 409)

  const { data: account, error: accountError } = await admin
    .from('connected_accounts')
    .insert({
      user_id: user.id,
      provider: 'ics',
      provider_account_id: providerAccountId,
      email: '',
      display_name: feed.name.slice(0, 200),
      label: label || feed.name.slice(0, 60),
      account_kind: kind,
      color: kind === 'work' ? '#BFCFDC' : '#E8C4A8',
      scopes: [],
      can_write: false,
    })
    .select('id, user_id, provider, email, label, account_kind, scopes, can_write, status')
    .single()
  if (accountError || !account) return json(req, { error: 'Não foi possível salvar a conexão.' }, 500)

  try {
    const { data: calendar, error } = await admin
      .from('external_calendars')
      .insert({
        user_id: user.id,
        connected_account_id: account.id,
        external_calendar_id: 'ics',
        name: feed.name.slice(0, 200),
        color: account.account_kind === 'work' ? '#BFCFDC' : '#E8C4A8',
        is_default: true,
        can_edit: false,
        is_selected: true,
      })
      .select('id')
      .single()
    if (error || !calendar) throw new Error(error?.message ?? 'calendário')
    await saveFeedUrl(admin, account.id as string, url)
    const stats = await storeFeed(admin, account as AccountRow, calendar.id as string, feed)
    await admin.rpc('ics_feed_meta_put', { p_account_id: account.id, p_etag: fetched.etag, p_last_modified: fetched.lastModified })
    const now = new Date().toISOString()
    await admin.from('external_calendars').update({ sync_status: 'ok', last_synced_at: now }).eq('id', calendar.id)
    await admin.from('connected_accounts').update({ last_synced_at: now }).eq('id', account.id)
    return json(req, { account_id: account.id, name: feed.name, events: stats.upserted, truncated: feed.truncated })
  } catch (e) {
    console.error('ics-connect', e)
    await admin.from('connected_accounts').delete().eq('id', account.id) // desfaz a conexão incompleta
    return json(req, { error: 'Não foi possível importar o calendário.' }, 500)
  }
})
