// Desconecta UMA conta Microsoft: remove assinaturas, tokens e dados importados dela.
// Outras contas e os eventos do My Planner não são afetados.
import { corsHeaders, json } from '../_shared/http.ts'
import { deleteSubscription } from '../_shared/microsoft/subscriptions.ts'
import { adminClient, authenticatedUser, graphFor, loadAccount } from '../_shared/microsoft/runtime.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json(req, { error: 'Não autenticado' }, 401)

  const { account_id } = (await req.json().catch(() => ({}))) as { account_id?: string }
  const admin = adminClient()
  const account = await loadAccount(admin, account_id ?? '', user.id)
  if (!account) return json(req, { error: 'Conta não encontrada' }, 404)

  // Melhor esforço: remove webhooks na Microsoft (a conta pode já estar sem acesso).
  if (account.provider !== 'ics') try {
    const graph = graphFor(admin, account)
    const { data: calendars } = await admin.from('external_calendars').select('id').eq('connected_account_id', account.id)
    for (const cal of calendars ?? []) {
      const { data } = await admin.rpc('ms_sync_state_get', { p_calendar_id: cal.id })
      const sub = (data as { subscription_id: string | null }[] | null)?.[0]?.subscription_id
      if (sub) await deleteSubscription(graph, sub)
    }
  } catch {
    // segue com a remoção local
  }

  // Cascata: tokens, calendários, estado de sincronização e eventos importados.
  const { error } = await admin.from('connected_accounts').delete().eq('id', account.id).eq('user_id', user.id)
  if (error) return json(req, { error: 'Não foi possível desconectar' }, 500)
  return json(req, { ok: true })
})
