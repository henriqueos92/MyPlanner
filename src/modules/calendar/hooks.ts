import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { CategoryRow } from '@/infrastructure/supabase/database.types'

/** IDs de entidades com alterações ainda não confirmadas pelo servidor. */
export function usePendingIds(): Set<string> {
  const ids = useLiveQuery(
    async () => (hasLocalDb() ? (await getLocalDb().outbox.toArray()).map((o) => o.entityId) : []),
    [],
  )
  return useMemo(() => new Set(ids ?? []), [ids])
}

export function useCategoryMap(categories: CategoryRow[]): Map<string, CategoryRow> {
  return useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
}
