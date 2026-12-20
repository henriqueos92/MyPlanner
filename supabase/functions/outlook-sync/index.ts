// Sincroniza os calendários das contas do usuário: Microsoft (Delta Query) e links .ics.
import { corsHeaders, json } from '../_shared/http.ts'
import { syncIcsAccount } from '../_shared/ics/runtime.ts'
import { adminClient, authenticatedUser, syncAccount, type AccountRow } from '../_shared/microsoft/runtime.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json(req, { error: 'Não autenticado' }, 401)

  const body = (await req.json().catch(() => ({}))) as { account_id?: string; calendar_id?: string; refresh_calendars?: boolean }
  const admin = adminClient()
  let query = admin
    .from('connected_accounts')
    .select('id, user_id, provider, email, label, account_kind, scopes, can_write, status')
    .eq('user_id', user.id)
    .neq('status', 'needs_reauth')
  if (body.account_id) query = query.eq('id', body.account_id)
  const { data: accounts, error } = await query
  if (error) return json(req, { error: 'Falha ao carregar contas' }, 500)

  const deadline = Date.now() + 100_000 // margem dentro do limite da Edge Function
  const results = []
  for (const account of (accounts ?? []) as AccountRow[]) {
    if (Date.now() > deadline) break
    results.push(
      account.provider === 'ics'
        ? await syncIcsAccount(admin, account)
        : await syncAccount(admin, account, { deadline, refreshCalendarList: body.refresh_calendars, onlyCalendarId: body.calendar_id }),
    )
  }
  return json(req, { results })
})
