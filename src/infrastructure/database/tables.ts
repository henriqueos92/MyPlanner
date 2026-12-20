import type { Table } from 'dexie'
import { ENTITIES, type EntityMap, type EntityType } from '@/infrastructure/sync/entities'
import type { PlannerLocalDb } from './local-db'

export function localTable<T extends EntityType>(db: PlannerLocalDb, type: T): Table<EntityMap[T], string> {
  return db.table(ENTITIES[type].local) as Table<EntityMap[T], string>
}
