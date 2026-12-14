import type { PlannerLocalDb } from '@/infrastructure/database/local-db'
import { localTable } from '@/infrastructure/database/tables'
import { getSupabase } from '@/infrastructure/supabase/client'
import { ENTITIES, ENTITY_TYPES, normalizeRecord, type EntityType } from './entities'

const PAGE = 500
/** Margem para transações que confirmam com updated_at anterior ao último cursor. */
const OVERLAP_MS = 2 * 60_000

const cursorKey = (type: EntityType) => `pull-cursor:${type}`

interface VersionedRow {
  id: string
  version: number
  updated_at: string
}

/**
 * Reconciliação incremental (servidor → local), por tabela, a partir do último
 * `updated_at` visto. Tombstones (deleted_at) também são recebidos, para que
 * registros excluídos em outro dispositivo não reapareçam.
 * Registros com operações locais pendentes não são sobrescritos.
 */
export async function pullEntity(db: PlannerLocalDb, type: EntityType): Promise<number> {
  const stored = (await db.meta.get(cursorKey(type)))?.value as string | undefined
  const since = stored ? new Date(new Date(stored).getTime() - OVERLAP_MS).toISOString() : null
  let maxSeen = stored ?? null
  let applied = 0
  let after: { updatedAt: string; id: string } | null = null

  for (;;) {
    let query = getSupabase().from(ENTITIES[type].remote).select('*').order('updated_at').order('id').limit(PAGE)
    if (after) {
      // Paginação por chave composta (updated_at, id): não perde linhas com o mesmo timestamp.
      query = query.or(`updated_at.gt.${after.updatedAt},and(updated_at.eq.${after.updatedAt},id.gt.${after.id})`)
    } else if (since) {
      query = query.gte('updated_at', since)
    }
    const { data, error } = await query
    if (error) throw new Error(error.message)
    const rows = (data ?? []) as unknown as VersionedRow[]
    if (rows.length === 0) break

    const pendingIds = new Set(
      (await db.outbox.where('entityId').anyOf(rows.map((r) => r.id)).toArray()).map((o) => o.entityId),
    )
    const table = localTable(db, type)
    await db.transaction('rw', table, async () => {
      for (const row of rows) {
        if (pendingIds.has(row.id)) continue
        const local = (await table.get(row.id)) as VersionedRow | undefined
        if (!local || row.version >= local.version) {
          await table.put(normalizeRecord(type, row as unknown as Record<string, unknown>) as never)
          applied++
        }
      }
    })

    const last = rows[rows.length - 1]
    if (!maxSeen || last.updated_at > maxSeen) maxSeen = last.updated_at
    if (rows.length < PAGE) break
    after = { updatedAt: last.updated_at, id: last.id }
  }

  if (maxSeen) await db.meta.put({ key: cursorKey(type), value: maxSeen })
  return applied
}

export async function pullAll(db: PlannerLocalDb): Promise<void> {
  for (const type of ENTITY_TYPES) await pullEntity(db, type)
}

/** Remove dados locais de workspaces aos quais o usuário não tem mais acesso. */
export async function purgeInaccessibleWorkspaces(db: PlannerLocalDb, allowedWorkspaceIds: string[]): Promise<void> {
  const allowed = new Set(allowedWorkspaceIds)
  for (const type of ENTITY_TYPES) {
    const table = localTable(db, type)
    const stale = (await table.toArray()).filter((r) => !allowed.has((r as { workspace_id: string }).workspace_id))
    if (stale.length === 0) continue
    const pending = new Set((await db.outbox.toArray()).map((o) => o.entityId))
    await table.bulkDelete(stale.filter((r) => !pending.has(r.id)).map((r) => r.id))
  }
}
