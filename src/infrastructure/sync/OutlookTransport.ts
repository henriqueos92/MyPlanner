import type { PlannerLocalDb } from '@/infrastructure/database/local-db'
import { getSupabase } from '@/infrastructure/supabase/client'
import type { ExternalEventRow } from '@/infrastructure/supabase/database.types'
import type { OutboxOperation, PushResult, SyncTransport } from './types'

interface WriteResponse {
  status: 'applied' | 'conflict' | 'rejected' | 'retry'
  message?: string
  event?: ExternalEventRow
}

/** Envia escritas do Outlook pela Edge Function `outlook-write` (idempotente por operation_id). */
export function createOutlookTransport(db: PlannerLocalDb): SyncTransport {
  return {
    async push(op: OutboxOperation): Promise<PushResult> {
      const { data, error } = await getSupabase().functions.invoke<WriteResponse>('outlook-write', {
        body: { operation_id: op.operationId, ...op.payload },
      })
      let res = data
      if (error) {
        const ctx = (error as { context?: Response }).context
        res = ctx ? ((await ctx.json().catch(() => null)) as WriteResponse | null) : null
        if (!res || res.status === 'retry' || !ctx || ctx.status >= 500 || ctx.status === 404) {
          throw new Error(res?.message ?? error.message ?? 'Falha ao falar com o Outlook')
        }
      }
      if (!res) throw new Error('Resposta vazia do servidor')
      if (res.status === 'applied') {
        await db.transaction('rw', db.externalEvents, async () => {
          if (op.operationType === 'create') await db.externalEvents.delete(op.entityId)
          if (res!.event) await db.externalEvents.put(res!.event)
        })
        return { status: 'applied' }
      }
      if (res.status === 'conflict') return { status: 'conflict', message: res.message }
      if (res.status === 'rejected') return { status: 'rejected', message: res.message ?? 'Operação recusada pelo Outlook' }
      throw new Error(res.message ?? 'Tente novamente')
    },
  }
}
