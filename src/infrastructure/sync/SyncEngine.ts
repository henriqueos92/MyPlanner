import type { SyncQueue } from './SyncQueue'
import type { OutboxOperation, PushResult, SyncTransport } from './types'

export interface SyncEngineOptions {
  queue: SyncQueue
  /** Transportes por tipo de entidade (registrados pelos módulos). */
  transports: Map<string, SyncTransport>
  isOnline: () => boolean
  onStatus?: (status: SyncRunStatus) => void
  /** Hooks de pull/reconciliação executados após o push. */
  pullers?: Array<() => Promise<void>>
}

export interface SyncRunStatus {
  phase: 'idle' | 'syncing' | 'error' | 'offline'
  pending: number
  failed: number
  conflicts: number
  lastError: string | null
  lastSyncedAt: string | null
}

/**
 * Motor de sincronização: envia a outbox em ordem, aplica backoff em falhas
 * transitórias, marca conflitos sem sobrescrever e executa a reconciliação.
 * Execuções concorrentes são agrupadas (uma por vez).
 */
export class SyncEngine {
  private running: Promise<void> | null = null
  private rerun = false
  private lastSyncedAt: string | null = null
  private readonly options: SyncEngineOptions

  constructor(options: SyncEngineOptions) {
    this.options = options
  }

  registerTransport(entityType: string, transport: SyncTransport): void {
    this.options.transports.set(entityType, transport)
  }

  async sync(): Promise<void> {
    if (this.running) {
      this.rerun = true
      return this.running
    }
    this.running = this.runLoop().finally(() => {
      this.running = null
    })
    return this.running
  }

  private async runLoop(): Promise<void> {
    do {
      this.rerun = false
      await this.runOnce()
    } while (this.rerun)
  }

  private async runOnce(): Promise<void> {
    const { queue, isOnline } = this.options
    if (!isOnline()) {
      await this.emit('offline', null)
      return
    }
    await this.emit('syncing', null)
    let lastError: string | null = null

    const batch = await queue.ready()
    for (const op of batch) {
      if (!isOnline()) break
      const transport = this.options.transports.get(op.entityType)
      if (!transport) continue // módulo ainda não registrado: mantém na fila
      const error = await this.pushOne(op, transport)
      if (error) lastError = error
    }

    for (const pull of this.options.pullers ?? []) {
      try {
        await pull()
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e)
        console.warn('Falha na reconciliação', e)
      }
    }

    if (!lastError) this.lastSyncedAt = new Date().toISOString()
    await this.emit(lastError ? 'error' : isOnline() ? 'idle' : 'offline', lastError)
  }

  private async pushOne(op: OutboxOperation, transport: SyncTransport): Promise<string | null> {
    const { queue } = this.options
    await queue.markProcessing(op.operationId)
    let result: PushResult
    try {
      result = await transport.push(op)
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      await queue.markFailed(op.operationId, message)
      return message
    }
    switch (result.status) {
      case 'applied':
        await queue.markCompleted(op.operationId)
        return null
      case 'conflict':
        await queue.markConflict(op.operationId, result.message ?? 'Conflito de versão', result.remote)
        return null
      case 'rejected':
        await queue.markFailed(op.operationId, result.message, true)
        return result.message
    }
  }

  private async emit(phase: SyncRunStatus['phase'], lastError: string | null): Promise<void> {
    if (!this.options.onStatus) return
    const counts = await this.options.queue.counts()
    this.options.onStatus({
      phase,
      pending: counts.pending,
      failed: counts.failed,
      conflicts: counts.conflict,
      lastError,
      lastSyncedAt: this.lastSyncedAt,
    })
  }
}
