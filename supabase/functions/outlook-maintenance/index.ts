// Tarefa agendada (pg_cron + pg_net, a cada 6 h): renova assinaturas de webhook e
// sincroniza contas sem atualização recente. Protegida por CRON_SECRET.
import { safeEqual } from '../_shared/microsoft/crypto.ts'
import { adminClient, env, loadAccount, syncAccount, type AccountRow } from '../_shared/microsoft/runtime.ts'

Deno.serve(async (req) => {
  const secret = req.headers.get('x-cron-secret') ?? ''
  if (!safeEqual(secret, env('CRON_SECRET'))) return new Response(null, { status: 401 })

  const admin = adminClient()
  const deadline = Date.now() + 110_000
  const stale = new Date(Date.now() - 6 * 3600_000).toISOString()

  // Contas com sincronização antiga (o syncAccount também renova as assinaturas).
  const { data: accounts } = await admin
    .from('connected_accounts')
    .select('id, user_id, email, label, account_kind, scopes, can_write, status')
    .eq('status', 'active')
    .or(`last_synced_at.is.null,last_synced_at.lt.${stale}`)
    .limit(50)
  let synced = 0
  for (const account of (accounts ?? []) as AccountRow[]) {
    if (Date.now() > deadline) break
    await syncAccount(admin, account, { deadline })
    synced++
  }

  // Assinaturas a expirar em 24 h de contas já atualizadas.
  const { data: expiring } = await admin.rpc('ms_expiring_subscriptions', { p_before: new Date(Date.now() + 24 * 3600_000).toISOString() })
  for (const row of (expiring ?? []) as { external_calendar_id: string }[]) {
    if (Date.now() > deadline) break
    const { data: cal } = await admin.from('external_calendars').select('connected_account_id').eq('id', row.external_calendar_id).maybeSingle()
    const account = cal ? await loadAccount(admin, cal.connected_account_id as string) : null
    if (account) await syncAccount(admin, account, { deadline, onlyCalendarId: row.external_calendar_id })
  }
  return new Response(JSON.stringify({ synced }), { headers: { 'Content-Type': 'application/json' } })
})
