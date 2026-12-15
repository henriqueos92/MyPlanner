import type { PlannerLocalDb } from '@/infrastructure/database/local-db'
import { getSupabase } from '@/infrastructure/supabase/client'
import type { ExternalEventRow } from '@/infrastructure/supabase/database.types'

const PAGE = 500
const OVERLAP_MS = 2 * 60_000
const CURSOR = 'pull-cursor:external_events'

/**
 * Reconciliação dos dados do Outlook (servidor → dispositivo). Contas e calendários
 * são poucos: substituídos por completo. Eventos: incremental por updated_at,
 * incluindo tombstones. Eventos com escrita pendente no dispositivo não são sobrescritos.
 */
export async function pullExternal(db: PlannerLocalDb): Promise<void> {
  const sb = getSupabase()
  const [accounts, calendars] = await Promise.all([
    sb.from('connected_accounts').select('*'),
    sb.from('external_calendars').select('*'),
  ])
  if (accounts.error) throw new Error(accounts.error.message)
  if (calendars.error) throw new Error(calendars.error.message)
  const accountIds = new Set((accounts.data ?? []).map((a) => a.id))
  const calendarIds = new Set((calendars.data ?? []).map((c) => c.id))

  await db.transaction('rw', db.accounts, db.externalCalendars, db.externalEvents, async () => {
    await db.accounts.clear()
    await db.accounts.bulkPut(accounts.data ?? [])
    await db.externalCalendars.clear()
    await db.externalCalendars.bulkPut(calendars.data ?? [])
    // Conta desconectada em outro dispositivo: remove os eventos dela.
    const orphans = await db.externalEvents.filter((e) => !accountIds.has(e.connected_account_id) || !calendarIds.has(e.external_calendar_id)).primaryKeys()
    await db.externalEvents.bulkDelete(orphans)
  })
  if (accountIds.size === 0) {
    await db.meta.delete(CURSOR)
    return
  }

  const stored = (await db.meta.get(CURSOR))?.value as string | undefined
  const since = stored ? new Date(new Date(stored).getTime() - OVERLAP_MS).toISOString() : null
  let after: { updatedAt: string; id: string } | null = null
  let maxSeen = stored ?? null
  for (;;) {
    let q = sb.from('external_events').select('*').order('updated_at').order('id').limit(PAGE)
    if (after) q = q.or(`updated_at.gt.${after.updatedAt},and(updated_at.eq.${after.updatedAt},id.gt.${after.id})`)
    else if (since) q = q.gte('updated_at', since)
    const { data, error } = await q
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as ExternalEventRow[]
    if (!rows.length) break
    const pending = new Set((await db.outbox.where('entityType').equals('outlook_event').toArray()).map((o) => o.entityId))
    await db.externalEvents.bulkPut(rows.filter((r) => !pending.has(r.id)))
    const last = rows[rows.length - 1]
    if (!maxSeen || last.updated_at > maxSeen) maxSeen = last.updated_at
    if (rows.length < PAGE) break
    after = { updatedAt: last.updated_at, id: last.id }
  }
  if (maxSeen) await db.meta.put({ key: CURSOR, value: maxSeen })
}
