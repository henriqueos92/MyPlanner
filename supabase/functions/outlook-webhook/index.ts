// Recebe notificações de mudança da Microsoft Graph. A notificação só dispara a
// sincronização incremental; os dados vêm sempre do Delta Query.
import { verifiedCalendarsFromNotifications } from '../_shared/microsoft/subscriptions.ts'
import { adminClient, loadAccount, runInBackground, syncAccount } from '../_shared/microsoft/runtime.ts'

Deno.serve(async (req) => {
  const url = new URL(req.url)
  // Validação da assinatura: ecoar o token em text/plain.
  const validationToken = url.searchParams.get('validationToken')
  if (validationToken) {
    return new Response(validationToken.slice(0, 1024), { status: 200, headers: { 'Content-Type': 'text/plain' } })
  }
  if (req.method !== 'POST') return new Response(null, { status: 405 })

  const body = (await req.json().catch(() => ({}))) as { value?: { subscriptionId: string; clientState?: string }[] }
  const admin = adminClient()
  const calendars = await verifiedCalendarsFromNotifications(body, async (subscriptionId) => {
    const { data } = await admin.rpc('ms_subscription_lookup', { p_subscription_id: subscriptionId })
    const row = (data as { external_calendar_id: string; client_state: string | null }[] | null)?.[0]
    return row?.client_state ? { calendarId: row.external_calendar_id, clientState: row.client_state } : null
  })

  runInBackground(
    (async () => {
      for (const calendarId of calendars.slice(0, 20)) {
        const { data: cal } = await admin.from('external_calendars').select('connected_account_id').eq('id', calendarId).maybeSingle()
        if (!cal) continue
        const account = await loadAccount(admin, cal.connected_account_id as string)
        if (account) await syncAccount(admin, account, { deadline: Date.now() + 60_000, onlyCalendarId: calendarId })
      }
    })(),
  )
  return new Response(null, { status: 202 })
})
