import Dexie, { type EntityTable } from 'dexie'
import type {
  PlannerSettingsRow,
  ProfileRow,
  WorkspaceMemberRow,
  WorkspaceRow,
} from '@/infrastructure/supabase/database.types'
import type { OutboxOperation } from '@/infrastructure/sync/types'

export interface MetaEntry {
  key: string
  value: unknown
}

/**
 * Banco local (IndexedDB) de UM usuário.
 * Cada usuário tem um banco próprio (`my-planner-<userId>`): dados de uma conta
 * nunca são lidos por outra, mesmo no mesmo dispositivo.
 */
export class PlannerLocalDb extends Dexie {
  workspaces!: EntityTable<WorkspaceRow, 'id'>
  members!: EntityTable<WorkspaceMemberRow & { key: string }, 'key'>
  profiles!: EntityTable<ProfileRow, 'id'>
  settings!: EntityTable<PlannerSettingsRow, 'user_id'>
  outbox!: EntityTable<OutboxOperation, 'operationId'>
  meta!: EntityTable<MetaEntry, 'key'>

  readonly userId: string

  constructor(userId: string) {
    super(localDbName(userId))
    this.userId = userId
    this.version(1).stores({
      workspaces: 'id, type, updated_at',
      members: 'key, workspace_id, user_id',
      profiles: 'id',
      settings: 'user_id',
      outbox: 'operationId, status, createdAt, entityType, entityId, [status+createdAt]',
      meta: 'key',
    })
  }
}

export function localDbName(userId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('userId inválido para banco local')
  return `my-planner-${userId}`
}

let current: PlannerLocalDb | null = null

/** Abre (ou reutiliza) o banco do usuário autenticado, fechando o de outro usuário. */
export function openLocalDb(userId: string): PlannerLocalDb {
  if (current && current.userId === userId) return current
  current?.close()
  current = new PlannerLocalDb(userId)
  return current
}

export function getLocalDb(): PlannerLocalDb {
  if (!current) throw new Error('Banco local não inicializado: nenhum usuário autenticado')
  return current
}

export function hasLocalDb(): boolean {
  return current !== null
}

export function closeLocalDb(): void {
  current?.close()
  current = null
}

/** Remove definitivamente os dados locais do usuário neste dispositivo. */
export async function deleteLocalDb(userId: string): Promise<void> {
  if (current?.userId === userId) closeLocalDb()
  await Dexie.delete(localDbName(userId))
}

/** Pede ao navegador armazenamento persistente (evita limpeza automática). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  try {
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
