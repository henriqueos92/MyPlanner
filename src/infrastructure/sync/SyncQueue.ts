import type { PlannerLocalDb } from '@/infrastructure/database/local-db'
import type { OperationType, OutboxOperation } from './types'

export const MAX_ATTEMPTS = 8
const BASE_BACKOFF_MS = 2_000
const MAX_BACKOFF_MS = 5 * 60_000

export interface EnqueueInput {
  entityId: string
  entityType: string
  operationType: OperationType
  workspaceId?: string | null
  payload: Record<string, unknown>
  baseVersion?: number | null
}

/** Garante createdAt estritamente crescente (a ordem da fila é a ordem das ações). */
let lastEnqueueMs = 0
function monotonicIso(now: Date): string {
  lastEnqueueMs = Math.max(now.getTime(), lastEnqueueMs + 1)
  return new Date(lastEnqueueMs).toISOString()
}

export function backoffDelay(attempts: number): number {
  return Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1))
}

/**
 * Outbox persistente: operações só saem da fila após confirmação do backend.
 * Nada é descartado automaticamente — falhas e conflitos ficam visíveis.
 */
export class SyncQueue {
  private readonly db: PlannerLocalDb
  private readonly now: () => Date

  constructor(db: PlannerLocalDb, now: () => Date = () => new Date()) {
    this.db = db
    this.now = now
  }

  async enqueue(input: EnqueueInput): Promise<OutboxOperation> {
    const op: OutboxOperation = {
      operationId: crypto.randomUUID(),
      entityId: input.entityId,
      entityType: input.entityType,
      operationType: input.operationType,
      workspaceId: input.workspaceId ?? null,
      payload: input.payload,
      baseVersion: input.baseVersion ?? null,
      status: 'pending',
      attempts: 0,
      lastAttemptAt: null,
      nextAttemptAt: null,
      error: null,
      createdAt: monotonicIso(this.now()),
    }
    await this.db.outbox.add(op)
    return op
  }

  /** Operações prontas para envio, em ordem de criação. */
  async ready(limit = 50): Promise<OutboxOperation[]> {
    const nowIso = this.now().toISOString()
    const candidates = await this.db.outbox
      .where('status')
      .anyOf('pending', 'failed')
      .sortBy('createdAt')
    return candidates
      .filter((op) => op.attempts < MAX_ATTEMPTS && (!op.nextAttemptAt || op.nextAttemptAt <= nowIso))
      .slice(0, limit)
  }

  async markProcessing(operationId: string): Promise<void> {
    await this.db.outbox.update(operationId, {
      status: 'processing',
      lastAttemptAt: this.now().toISOString(),
    })
  }

  /** Remove somente após confirmação do servidor. */
  async markCompleted(operationId: string): Promise<void> {
    await this.db.outbox.delete(operationId)
  }

  async markFailed(operationId: string, error: string, permanent = false): Promise<void> {
    await this.db.transaction('rw', this.db.outbox, async () => {
      const op = await this.db.outbox.get(operationId)
      if (!op) return
      const attempts = op.attempts + 1
      await this.db.outbox.update(operationId, {
        status: 'failed',
        attempts: permanent ? MAX_ATTEMPTS : attempts,
        error,
        nextAttemptAt: new Date(this.now().getTime() + backoffDelay(attempts)).toISOString(),
      })
    })
  }

  async markConflict(operationId: string, error: string, remote?: Record<string, unknown> | null): Promise<void> {
    await this.db.outbox.update(operationId, { status: 'conflict', error, conflictRemote: remote ?? null })
  }

  async byStatus(...statuses: OutboxOperation['status'][]): Promise<OutboxOperation[]> {
    return (await this.db.outbox.where('status').anyOf(statuses).toArray()).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    )
  }

  /** Recoloca na fila uma operação com falha permanente ou conflito resolvido. */
  async retry(operationId: string): Promise<void> {
    await this.db.outbox.update(operationId, {
      status: 'pending',
      attempts: 0,
      nextAttemptAt: null,
      error: null,
    })
  }

  /** Descarta uma operação — apenas por decisão explícita do usuário. */
  async discard(operationId: string): Promise<void> {
    await this.db.outbox.delete(operationId)
  }

  /**
   * Conexão restabelecida: falhas transitórias (ainda abaixo do limite) podem ser
   * reenviadas imediatamente, sem esperar o backoff acumulado durante a queda.
   */
  async resetBackoff(): Promise<number> {
    return this.db.outbox
      .where('status')
      .equals('failed')
      .filter((op) => op.attempts < MAX_ATTEMPTS)
      .modify({ nextAttemptAt: null })
  }

  /** Operações interrompidas (app fechado durante o envio) voltam para pending. */
  async recoverInterrupted(): Promise<number> {
    return this.db.outbox.where('status').equals('processing').modify({ status: 'pending' })
  }

  async counts(): Promise<{ pending: number; failed: number; conflict: number }> {
    const [pending, processing, failed, conflict] = await Promise.all([
      this.db.outbox.where('status').equals('pending').count(),
      this.db.outbox.where('status').equals('processing').count(),
      this.db.outbox.where('status').equals('failed').count(),
      this.db.outbox.where('status').equals('conflict').count(),
    ])
    return { pending: pending + processing, failed, conflict }
  }

  async all(): Promise<OutboxOperation[]> {
    return this.db.outbox.orderBy('createdAt').toArray()
  }
}
