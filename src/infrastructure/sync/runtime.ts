import type { RealtimeChannel } from '@supabase/supabase-js'
import {
  closeLocalDb,
  openLocalDb,
  requestPersistentStorage,
  type PlannerLocalDb,
} from '@/infrastructure/database/local-db'
import { getSupabase } from '@/infrastructure/supabase/client'
import { ENTITIES, ENTITY_TYPES, type EntityType } from './entities'
import { pullAll, purgeInaccessibleWorkspaces } from './puller'
import { ConflictResolver } from './ConflictResolver'
import { createMediaTransport } from '@/services/notebooks/mediaService'
import { pullExternal } from './externalPuller'
import { createOutlookTransport } from './OutlookTransport'
import { createSupabaseTransport } from './SupabaseTransport'
import { SyncEngine } from './SyncEngine'
import { SyncQueue } from './SyncQueue'
import { useSyncStatus } from './SyncStatus'
import type { SyncTransport } from './types'

const SYNC_INTERVAL_MS = 60_000

let engine: SyncEngine | null = null
let queue: SyncQueue | null = null
let teardown: (() => void) | null = null
let currentDb: PlannerLocalDb | null = null
const transports = new Map<string, SyncTransport>()

const OUTLOOK_INTERVAL_MS = 15 * 60_000
let outlookRunning = false

/**
 * Pede ao backend uma sincronização incremental do Outlook ao abrir o app e a cada
 * 15 minutos de uso (os webhooks cobrem mudanças entre esses momentos).
 */
async function maybeSyncOutlook(db: PlannerLocalDb): Promise<void> {
  if (outlookRunning || (await db.accounts.count()) === 0) return
  const last = (await db.meta.get('outlook-last-sync'))?.value as number | undefined
  if (last && Date.now() - last < OUTLOOK_INTERVAL_MS) return
  outlookRunning = true
  try {
    await db.meta.put({ key: 'outlook-last-sync', value: Date.now() })
    const { error } = await getSupabase().functions.invoke('outlook-sync', { body: {} })
    if (!error) await pullExternal(db)
  } finally {
    outlookRunning = false
  }
}

/** Realtime só avisa que algo mudou; os dados vêm da reconciliação (com RLS). */
function subscribeRealtime(onChange: () => void): RealtimeChannel | null {
  try {
    const channel = getSupabase().channel('planner-changes')
    for (const table of [...ENTITY_TYPES.map((t) => ENTITIES[t].remote), 'external_events', 'external_calendars', 'connected_accounts']) {
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, onChange)
    }
    channel.subscribe()
    return channel
  } catch {
    return null
  }
}

/**
 * Inicia a camada offline para o usuário: abre o banco local dele, recupera
 * operações interrompidas e agenda sincronizações (abertura, reconexão,
 * retorno do app ao primeiro plano e intervalo durante o uso).
 * Não há sincronização em segundo plano no iPadOS.
 */
export async function startSyncRuntime(userId: string): Promise<void> {
  stopSyncRuntime()
  const db = openLocalDb(userId)
  currentDb = db
  queue = new SyncQueue(db)
  const transport = createSupabaseTransport(db)
  for (const type of ENTITY_TYPES) transports.set(type, transport)
  transports.set('outlook_event', createOutlookTransport(db))
  transports.set('media_upload', createMediaTransport(db))
  await queue.recoverInterrupted()
  await queue.resetBackoff()
  void requestPersistentStorage()

  const status = useSyncStatus.getState()
  const initialDone = !!(await db.meta.get('initial-sync-done'))
  status.set({ initialSync: !initialDone })
  engine = new SyncEngine({
    queue,
    transports,
    isOnline: () => navigator.onLine,
    onStatus: (s) => {
      status.set(s)
      // Primeira carga concluída: a partir daqui o dispositivo funciona offline.
      if (s.lastSyncedAt && useSyncStatus.getState().initialSync) {
        void db.meta.put({ key: 'initial-sync-done', value: s.lastSyncedAt })
        status.set({ initialSync: false })
      }
    },
    pullers: [() => pullAll(db), () => pullExternal(db), () => maybeSyncOutlook(db)],
    lockName: `my-planner-sync:${userId}`,
  })

  const run = () => void engine?.sync()
  const onOnline = () => {
    useSyncStatus.getState().set({ online: true })
    void queue?.resetBackoff().finally(run)
  }
  const onOffline = () => useSyncStatus.getState().set({ online: false, phase: 'offline' })
  const onVisible = () => {
    if (document.visibilityState === 'visible') run()
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  const interval = window.setInterval(run, SYNC_INTERVAL_MS)
  let debounce: number | undefined
  const channel = subscribeRealtime(() => {
    window.clearTimeout(debounce)
    debounce = window.setTimeout(run, 400)
  })

  teardown = () => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisible)
    window.clearInterval(interval)
    window.clearTimeout(debounce)
    if (channel) void getSupabase().removeChannel(channel)
  }
  useSyncStatus.getState().set({ online: navigator.onLine })
  run()
}

export function stopSyncRuntime(): void {
  teardown?.()
  teardown = null
  engine = null
  queue = null
  currentDb = null
  transports.clear()
  closeLocalDb()
  useSyncStatus.getState().set({ phase: 'idle', pending: 0, failed: 0, conflicts: 0, lastError: null, lastSyncedAt: null, initialSync: false })
}

export function registerSyncTransport(entityType: string, transport: SyncTransport): void {
  transports.set(entityType, transport)
}

/** Recoloca na fila todas as operações com falha definitiva (decisão do usuário). */
export async function retryFailedOperations(): Promise<number> {
  if (!queue) return 0
  const failed = await queue.byStatus('failed')
  for (const op of failed) await queue.retry(op.operationId)
  void engine?.sync()
  return failed.length
}

export async function purgeWorkspacesExcept(workspaceIds: string[]): Promise<void> {
  if (currentDb) await purgeInaccessibleWorkspaces(currentDb, workspaceIds)
}

export function getSyncQueue(): SyncQueue {
  if (!queue) throw new Error('Sincronização não iniciada')
  return queue
}

export function requestSync(): Promise<void> {
  return engine?.sync() ?? Promise.resolve()
}

export async function pendingOperationCount(): Promise<number> {
  if (!queue) return 0
  const c = await queue.counts()
  return c.pending + c.failed + c.conflict
}

/** Busca um registro no servidor (para resolver conflitos). */
async function fetchRemote(type: EntityType, id: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await getSupabase().from(ENTITIES[type].remote).select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  return (data as Record<string, unknown> | null) ?? null
}

export function getConflictResolver(): ConflictResolver {
  if (!currentDb) throw new Error('Sincronização não iniciada')
  return new ConflictResolver(currentDb, fetchRemote)
}
