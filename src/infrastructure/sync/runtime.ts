import { openLocalDb, closeLocalDb, requestPersistentStorage } from '@/infrastructure/database/local-db'
import { SyncEngine } from './SyncEngine'
import { SyncQueue } from './SyncQueue'
import { useSyncStatus } from './SyncStatus'
import type { SyncTransport } from './types'

const SYNC_INTERVAL_MS = 60_000

let engine: SyncEngine | null = null
let queue: SyncQueue | null = null
let teardown: (() => void) | null = null
const transports = new Map<string, SyncTransport>()

/**
 * Inicia a camada offline para o usuário: abre o banco local dele, recupera
 * operações interrompidas e agenda sincronizações (abertura, reconexão,
 * retorno do app ao primeiro plano e intervalo durante o uso).
 * Não há sincronização em segundo plano no iPadOS.
 */
export async function startSyncRuntime(userId: string): Promise<void> {
  stopSyncRuntime()
  const db = openLocalDb(userId)
  queue = new SyncQueue(db)
  await queue.recoverInterrupted()
  void requestPersistentStorage()

  const status = useSyncStatus.getState()
  engine = new SyncEngine({
    queue,
    transports,
    isOnline: () => navigator.onLine,
    onStatus: (s) => status.set(s),
  })

  const run = () => void engine?.sync()
  const onOnline = () => {
    useSyncStatus.getState().set({ online: true })
    run()
  }
  const onOffline = () => useSyncStatus.getState().set({ online: false, phase: 'offline' })
  const onVisible = () => {
    if (document.visibilityState === 'visible') run()
  }
  window.addEventListener('online', onOnline)
  window.addEventListener('offline', onOffline)
  document.addEventListener('visibilitychange', onVisible)
  const interval = window.setInterval(run, SYNC_INTERVAL_MS)

  teardown = () => {
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    document.removeEventListener('visibilitychange', onVisible)
    window.clearInterval(interval)
  }
  useSyncStatus.getState().set({ online: navigator.onLine })
  run()
}

export function stopSyncRuntime(): void {
  teardown?.()
  teardown = null
  engine = null
  queue = null
  closeLocalDb()
  useSyncStatus.getState().set({ phase: 'idle', pending: 0, failed: 0, conflicts: 0, lastError: null, lastSyncedAt: null })
}

export function registerSyncTransport(entityType: string, transport: SyncTransport): void {
  transports.set(entityType, transport)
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
