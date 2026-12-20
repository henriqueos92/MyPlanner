import type { PlannerLocalDb } from '@/infrastructure/database/local-db'
import { localTable } from '@/infrastructure/database/tables'
import { getSupabase } from '@/infrastructure/supabase/client'
import { normalizeRecord, type EntityType } from './entities'
import type { ApplyOperationResult } from '@/infrastructure/supabase/database.types'
import type { OutboxOperation, PushResult, SyncTransport } from './types'

/** Há outra operação pendente para a mesma entidade (além desta)? */
export async function hasOtherPendingOps(db: PlannerLocalDb, entityId: string, exceptOperationId?: string) {
  const ops = await db.outbox.where('entityId').equals(entityId).toArray()
  return ops.some((o) => o.operationId !== exceptOperationId)
}

async function handleApplied(db: PlannerLocalDb, op: OutboxOperation, data: ApplyOperationResult): Promise<PushResult> {
  if (data.status === 'applied') {
    // O registro do servidor é a verdade, exceto se houver alterações locais ainda na fila.
    if (!(await hasOtherPendingOps(db, op.entityId, op.operationId))) {
      const type = op.entityType as EntityType
      await localTable(db, type).put(normalizeRecord(type, data.record) as never)
    }
    return { status: 'applied', serverVersion: data.version }
  }
  if (data.status === 'conflict') return { status: 'conflict', remote: data.remote, message: data.message }
  return { status: 'rejected', message: data.message }
}

/** Envia operações pela RPC `apply_operation` (idempotente, com versionamento otimista). */
export function createSupabaseTransport(db: PlannerLocalDb): SyncTransport {
  return {
    async pushBatch(ops: OutboxOperation[]): Promise<PushResult[]> {
      const { data, error } = await getSupabase().rpc('apply_operations', {
        p_operations: ops.map((op) => ({
          operation_id: op.operationId,
          entity_type: op.entityType,
          operation_type: op.operationType,
          entity_id: op.entityId,
          workspace_id: op.workspaceId,
          base_version: op.baseVersion,
          payload: op.payload,
        })),
      })
      if (error) throw new Error(error.message || 'Falha de comunicação com o servidor')
      if (!Array.isArray(data) || data.length !== ops.length) throw new Error('Resposta do lote inválida')
      const results: PushResult[] = []
      for (const [i, op] of ops.entries()) results.push(await handleApplied(db, op, data[i]))
      return results
    },

    async push(op: OutboxOperation): Promise<PushResult> {
      const { data, error } = await getSupabase().rpc('apply_operation', {
        p_operation_id: op.operationId,
        p_entity_type: op.entityType,
        p_operation_type: op.operationType,
        p_entity_id: op.entityId,
        p_workspace_id: op.workspaceId!,
        p_base_version: op.baseVersion,
        p_payload: op.payload,
      })
      // Erro de transporte/servidor: transitório, a engine tenta de novo com backoff.
      if (error) throw new Error(error.message || 'Falha de comunicação com o servidor')
      if (!data) throw new Error('Resposta vazia do servidor')

      return handleApplied(db, op, data)
    },
  }
}
