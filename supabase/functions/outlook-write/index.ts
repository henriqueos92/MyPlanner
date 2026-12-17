// Cria, edita ou exclui eventos no Outlook em nome do usuário (somente com Calendars.ReadWrite).
// Idempotente por operation_id; edições usam If-Match (changeKey) para detectar conflitos.
import { corsHeaders, json } from '../_shared/http.ts'
import { syncCalendar } from '../_shared/microsoft/delta.ts'
import { GraphError } from '../_shared/microsoft/graph.ts'
import { adminClient, authenticatedUser, errorText, eventRowFromGraph, graphFor, loadAccount, outlookWriteAllowed, supabaseSyncStore } from '../_shared/microsoft/runtime.ts'
import { createOutlookEvent, deleteOutlookEvent, updateOutlookEvent, WriteConflictError, type OutlookEventInput } from '../_shared/microsoft/writer.ts'

type Body = {
  operation_id?: string
  action?: 'create' | 'update' | 'delete'
  scope?: 'this' | 'series'
  calendar_id?: string // external_calendars.id (criação)
  event_id?: string // external_events.id (edição/exclusão)
  input?: OutlookEventInput
  /** Decisão do usuário num conflito: sobrescrever ignorando o changeKey. */
  force?: boolean
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json(req, { error: 'Não autenticado' }, 401)
  if (!outlookWriteAllowed()) {
    return json(req, { status: 'rejected', message: 'O My Planner está configurado para somente ler o Outlook. Nada é criado ou alterado lá.' }, 403)
  }

  const body = (await req.json().catch(() => ({}))) as Body
  if (!body.operation_id || !/^[0-9a-f-]{36}$/i.test(body.operation_id) || !body.action) {
    return json(req, { status: 'rejected', message: 'Operação inválida' }, 400)
  }
  const admin = adminClient()

  const { data: receipt } = await admin.rpc('ms_write_receipt_get', { p_operation_id: body.operation_id, p_user_id: user.id })
  if (receipt) return json(req, receipt)

  const finish = async (result: Record<string, unknown>, status = 200) => {
    if (result.status !== 'retry') {
      await admin.rpc('ms_write_receipt_put', { p_operation_id: body.operation_id, p_user_id: user.id, p_result: result })
    }
    return json(req, result, status)
  }

  try {
    // Resolve calendário e evento garantindo que pertencem ao usuário.
    let calendar: { id: string; external_calendar_id: string; can_edit: boolean; connected_account_id: string } | null = null
    let event: { id: string; external_event_id: string; series_master_id: string | null; change_key: string | null; all_day: boolean } | null = null
    if (body.action === 'create') {
      const { data } = await admin
        .from('external_calendars')
        .select('id, external_calendar_id, can_edit, connected_account_id')
        .eq('id', body.calendar_id ?? '')
        .eq('user_id', user.id)
        .maybeSingle()
      calendar = data
    } else {
      const { data } = await admin
        .from('external_events')
        .select('id, external_event_id, series_master_id, change_key, all_day, external_calendar_id')
        .eq('id', body.event_id ?? '')
        .eq('user_id', user.id)
        .maybeSingle()
      event = data
      if (data) {
        const { data: cal } = await admin
          .from('external_calendars')
          .select('id, external_calendar_id, can_edit, connected_account_id')
          .eq('id', data.external_calendar_id)
          .maybeSingle()
        calendar = cal
      }
    }
    if (!calendar) return finish({ status: 'rejected', message: 'Calendário ou evento não encontrado' }, 404)

    const account = await loadAccount(admin, calendar.connected_account_id, user.id)
    if (!account) return finish({ status: 'rejected', message: 'Conta não encontrada' }, 404)
    if (!account.can_write || !calendar.can_edit) {
      return finish({ status: 'rejected', message: 'Esta conta ou calendário está conectado somente para leitura.' }, 403)
    }
    const graph = graphFor(admin, account)

    if (body.action === 'create') {
      if (!body.input) return finish({ status: 'rejected', message: 'Dados do evento ausentes' }, 400)
      const created = await createOutlookEvent(graph, calendar.external_calendar_id, body.input)
      if (created.type === 'seriesMaster') {
        // Série: busca as ocorrências pelo delta para manter o modelo de instâncias.
        await syncCalendar({ graph, store: supabaseSyncStore(admin, account), calendarId: calendar.id, externalCalendarId: calendar.external_calendar_id, deadline: Date.now() + 30_000 })
        return finish({ status: 'applied', external_event_id: created.id })
      }
      const row = eventRowFromGraph(account, calendar.id, created)
      const { data, error } = await admin.from('external_events').upsert(row, { onConflict: 'external_calendar_id,external_event_id' }).select('*').single()
      if (error) throw new Error(error.message)
      return finish({ status: 'applied', event: data })
    }

    if (!event) return finish({ status: 'rejected', message: 'Evento não encontrado' }, 404)
    const targetId = body.scope === 'series' && event.series_master_id ? event.series_master_id : event.external_event_id

    if (body.action === 'delete') {
      await deleteOutlookEvent(graph, targetId)
      if (body.scope === 'series' && event.series_master_id) {
        await admin.from('external_events').update({ deleted_at: new Date().toISOString() }).eq('external_calendar_id', calendar.id).eq('series_master_id', event.series_master_id)
      } else {
        await admin.from('external_events').update({ deleted_at: new Date().toISOString() }).eq('id', event.id)
      }
      return finish({ status: 'applied' })
    }

    if (!body.input) return finish({ status: 'rejected', message: 'Dados do evento ausentes' }, 400)
    const updated = await updateOutlookEvent(graph, targetId, body.input, body.scope === 'series' || body.force ? null : event.change_key)
    if (updated?.type === 'seriesMaster') {
      await syncCalendar({ graph, store: supabaseSyncStore(admin, account), calendarId: calendar.id, externalCalendarId: calendar.external_calendar_id, deadline: Date.now() + 30_000 })
      return finish({ status: 'applied' })
    }
    const row = eventRowFromGraph(account, calendar.id, updated)
    const { data, error } = await admin.from('external_events').upsert(row, { onConflict: 'external_calendar_id,external_event_id' }).select('*').single()
    if (error) throw new Error(error.message)
    return finish({ status: 'applied', event: data })
  } catch (e) {
    if (e instanceof WriteConflictError) return finish({ status: 'conflict', message: e.message }, 409)
    if (e instanceof GraphError && e.status >= 400 && e.status < 500 && e.status !== 429) {
      return finish({ status: 'rejected', message: e.message, code: e.code }, 400)
    }
    // Falha transitória: sem recibo, o cliente tenta de novo.
    return json(req, { status: 'retry', message: errorText(e) }, 503)
  }
})
