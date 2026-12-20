import { getLocalDb } from '@/infrastructure/database/local-db'
import { localTable } from '@/infrastructure/database/tables'
import { entityDefaults, type EntityMap, type EntityType } from '@/infrastructure/sync/entities'
import { requestSync } from '@/infrastructure/sync/runtime'
import { SyncQueue } from '@/infrastructure/sync/SyncQueue'

type Row<T extends EntityType> = EntityMap[T]
type Editable<T extends EntityType> = Omit<
  Row<T>,
  'id' | 'workspace_id' | 'created_by' | 'updated_by' | 'created_at' | 'updated_at' | 'version' | 'deleted_at'
>

/** Remove chaves `undefined` (o JSON da outbox não as transporta). */
function clean<T extends object>(value: T): Partial<T> {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as Partial<T>
}

/**
 * Escritas offline-first: grava no IndexedDB e cria a operação na outbox na MESMA
 * transação, atualiza a interface imediatamente e agenda o envio.
 *
 * Versões: o registro local guarda a versão esperada após o servidor aplicar a
 * operação (create → 1, update/delete → base + 1). Operações em sequência sobre
 * o mesmo registro usam a versão anterior como base, sem gerar falso conflito.
 */
export const syncedRepository = {
  async create<T extends EntityType>(
    type: T,
    workspaceId: string,
    values: Partial<Editable<T>>,
    id: string = crypto.randomUUID(),
  ): Promise<Row<T>> {
    const db = getLocalDb()
    const now = new Date().toISOString()
    const payload = clean(values) as Record<string, unknown>
    const record = {
      ...entityDefaults(type),
      ...payload,
      id,
      workspace_id: workspaceId,
      created_by: db.userId,
      updated_by: db.userId,
      created_at: now,
      updated_at: now,
      version: 1,
      deleted_at: null,
    } as unknown as Row<T>

    const queue = new SyncQueue(db)
    await db.transaction('rw', localTable(db, type), db.outbox, async () => {
      await localTable(db, type).add(record)
      await queue.enqueue({ entityId: id, entityType: type, operationType: 'create', workspaceId, payload, baseVersion: null })
    })
    void requestSync()
    return record
  },

  async update<T extends EntityType>(type: T, id: string, patch: Partial<Editable<T>>): Promise<Row<T>> {
    const db = getLocalDb()
    const payload = clean(patch) as Record<string, unknown>
    const queue = new SyncQueue(db)
    let updated: Row<T> | undefined
    await db.transaction('rw', localTable(db, type), db.outbox, async () => {
      const current = await localTable(db, type).get(id)
      if (!current || current.deleted_at) throw new Error('Registro não encontrado neste dispositivo.')
      updated = {
        ...current,
        ...payload,
        version: current.version + 1,
        updated_at: new Date().toISOString(),
        updated_by: db.userId,
      }
      await localTable(db, type).put(updated)
      await queue.enqueue({
        entityId: id,
        entityType: type,
        operationType: 'update',
        workspaceId: current.workspace_id,
        payload,
        baseVersion: current.version,
      })
    })
    void requestSync()
    return updated!
  },

  async remove<T extends EntityType>(type: T, id: string): Promise<void> {
    const db = getLocalDb()
    const queue = new SyncQueue(db)
    await db.transaction('rw', localTable(db, type), db.outbox, async () => {
      const current = await localTable(db, type).get(id)
      if (!current || current.deleted_at) return
      const now = new Date().toISOString()
      await localTable(db, type).put({ ...current, deleted_at: now, updated_at: now, version: current.version + 1 })
      await queue.enqueue({
        entityId: id,
        entityType: type,
        operationType: 'delete',
        workspaceId: current.workspace_id,
        payload: {},
        baseVersion: current.version,
      })
    })
    void requestSync()
  },

  /** Desfaz uma exclusão lógica (ex.: desfazer a borracha) mantendo o mesmo registro. */
  async restore<T extends EntityType>(type: T, id: string): Promise<void> {
    const db = getLocalDb()
    const queue = new SyncQueue(db)
    await db.transaction('rw', localTable(db, type), db.outbox, async () => {
      const current = await localTable(db, type).get(id)
      if (!current || !current.deleted_at) return
      await localTable(db, type).put({ ...current, deleted_at: null, updated_at: new Date().toISOString(), version: current.version + 1 })
      await queue.enqueue({
        entityId: id,
        entityType: type,
        operationType: 'restore',
        workspaceId: current.workspace_id,
        payload: {},
        baseVersion: current.version,
      })
    })
    void requestSync()
  },

  async get<T extends EntityType>(type: T, id: string): Promise<Row<T> | undefined> {
    return localTable(getLocalDb(), type).get(id)
  },
}
