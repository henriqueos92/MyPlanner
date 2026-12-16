export type OutboxStatus = 'pending' | 'processing' | 'failed' | 'conflict' | 'completed'
export type OperationType = 'create' | 'update' | 'delete' | 'restore'

export interface OutboxOperation {
  /** UUID próprio da operação: chave de idempotência no backend. */
  operationId: string
  entityId: string
  entityType: string
  operationType: OperationType
  workspaceId: string | null
  payload: Record<string, unknown>
  /** Versão do registro sobre a qual a alteração foi feita (versionamento otimista). */
  baseVersion: number | null
  status: OutboxStatus
  attempts: number
  lastAttemptAt: string | null
  nextAttemptAt: string | null
  error: string | null
  /** Estado do servidor no momento do conflito (para a tela de resolução). */
  conflictRemote?: Record<string, unknown> | null
  createdAt: string
}

export type PushResult =
  | { status: 'applied'; serverVersion?: number }
  | { status: 'conflict'; remote?: Record<string, unknown>; message?: string }
  | { status: 'rejected'; message: string }

/** Envia uma operação ao backend. Lança erro em falhas transitórias (rede, 5xx). */
export interface SyncTransport {
  push(operation: OutboxOperation): Promise<PushResult>
  /** Opcional: várias operações numa chamada (mesma ordem nos resultados). */
  pushBatch?(operations: OutboxOperation[]): Promise<PushResult[]>
}
