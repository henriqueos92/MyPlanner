import type { PlannerLocalDb } from '@/infrastructure/database/local-db'
import { localTable } from '@/infrastructure/database/tables'
import { normalizeRecord, type EntityType } from './entities'
import type { OutboxOperation } from './types'

export type ConflictDecision = 'keep-local' | 'use-remote' | 'retry' | 'discard'

export interface ConflictLogEntry {
  at: string
  operationId: string
  entityType: string
  entityId: string
  decision: ConflictDecision
  error: string | null
}

const LOG_KEY = 'conflict-log'
const LOG_LIMIT = 200

/** Busca o estado atual de um registro no servidor (null = não existe ou sem acesso). */
export type RemoteFetcher = (type: EntityType, id: string) => Promise<Record<string, unknown> | null>

async function log(db: PlannerLocalDb, op: OutboxOperation, decision: ConflictDecision): Promise<void> {
  const current = ((await db.meta.get(LOG_KEY))?.value as ConflictLogEntry[] | undefined) ?? []
  const entry: ConflictLogEntry = {
    at: new Date().toISOString(),
    operationId: op.operationId,
    entityType: op.entityType,
    entityId: op.entityId,
    decision,
    error: op.error,
  }
  await db.meta.put({ key: LOG_KEY, value: [entry, ...current].slice(0, LOG_LIMIT) })
}

/**
 * Resolução explícita de conflitos e falhas. Nada é descartado sem decisão do usuário,
 * e toda decisão é registrada.
 */
export class ConflictResolver {
  private readonly db: PlannerLocalDb
  private readonly fetchRemote: RemoteFetcher

  constructor(db: PlannerLocalDb, fetchRemote: RemoteFetcher) {
    this.db = db
    this.fetchRemote = fetchRemote
  }

  /** Mantém a versão local: reenvia a alteração sobre a versão atual do servidor. */
  async keepLocal(op: OutboxOperation): Promise<void> {
    if (op.entityType === 'outlook_event') {
      // Outlook: reenvia ignorando o changeKey (sobrescreve a versão do Outlook por decisão do usuário).
      await this.db.transaction('rw', this.db.outbox, this.db.meta, async () => {
        await this.db.outbox.update(op.operationId, {
          status: 'pending',
          attempts: 0,
          nextAttemptAt: null,
          error: null,
          payload: { ...op.payload, force: true },
        })
        await log(this.db, op, 'keep-local')
      })
      return
    }
    const remote = op.conflictRemote ?? (await this.fetchRemote(op.entityType as EntityType, op.entityId))
    const remoteVersion = typeof remote?.version === 'number' ? remote.version : null
    if (remote?.deleted_at && op.operationType !== 'delete') {
      // Excluído em outro dispositivo: recria com os dados locais como um novo registro.
      throw new Error('Este registro foi excluído em outro dispositivo. Use a versão do servidor ou recrie-o.')
    }
    const table = localTable(this.db, op.entityType as EntityType)
    await this.db.transaction('rw', this.db.outbox, table, this.db.meta, async () => {
      // Rebase desta e das operações seguintes do mesmo registro sobre a versão do servidor.
      const chain = (await this.db.outbox.where('entityId').equals(op.entityId).toArray())
        .filter((o) => o.createdAt >= op.createdAt)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      for (const [i, o] of chain.entries()) {
        await this.db.outbox.update(o.operationId, {
          status: 'pending',
          attempts: 0,
          nextAttemptAt: null,
          error: null,
          baseVersion: remoteVersion === null ? null : remoteVersion + i,
          conflictRemote: null,
        })
      }
      const local = await table.get(op.entityId)
      if (local && remoteVersion !== null) await table.put({ ...local, version: remoteVersion + chain.length })
      await log(this.db, op, 'keep-local')
    })
  }

  /** Usa a versão do servidor: descarta as alterações locais pendentes deste registro. */
  async useRemote(op: OutboxOperation): Promise<void> {
    const remote =
      op.entityType === 'outlook_event' ? null : (op.conflictRemote ?? (await this.fetchRemote(op.entityType as EntityType, op.entityId)))
    await this.replaceWithRemote(op, remote, 'use-remote')
  }

  /** Recoloca uma operação com falha na fila. */
  async retry(op: OutboxOperation): Promise<void> {
    await this.db.transaction('rw', this.db.outbox, this.db.meta, async () => {
      await this.db.outbox.update(op.operationId, { status: 'pending', attempts: 0, nextAttemptAt: null, error: null })
      await log(this.db, op, 'retry')
    })
  }

  /** Descarta uma alteração rejeitada e restaura o estado do servidor (ou remove, se não existir lá). */
  async discard(op: OutboxOperation): Promise<void> {
    const remote = op.entityType === 'outlook_event' || op.entityType === 'media_upload' ? null : await this.fetchRemote(op.entityType as EntityType, op.entityId)
    await this.replaceWithRemote(op, remote, 'discard')
  }

  private async replaceWithRemote(op: OutboxOperation, remote: Record<string, unknown> | null, decision: ConflictDecision) {
    if (op.entityType === 'media_upload') {
      // Envio de imagem descartado: remove o arquivo local e a pendência (o item some na próxima reconciliação).
      await this.db.transaction('rw', this.db.outbox, this.db.media, this.db.meta, async () => {
        await this.db.outbox.delete(op.operationId)
        await this.db.media.delete(op.entityId)
        await log(this.db, op, decision)
      })
      return
    }
    if (op.entityType === 'outlook_event') {
      await this.db.transaction('rw', this.db.outbox, this.db.externalEvents, this.db.meta, async () => {
        const ops = await this.db.outbox.where('entityId').equals(op.entityId).toArray()
        await this.db.outbox.bulkDelete(ops.map((o) => o.operationId))
        if (ops.some((o) => o.operationType === 'create')) await this.db.externalEvents.delete(op.entityId)
        // Rebaixa o cursor para a próxima reconciliação trazer o estado atual do Outlook.
        await this.db.meta.delete('pull-cursor:external_events')
        await log(this.db, op, decision)
      })
      return
    }
    const table = localTable(this.db, op.entityType as EntityType)
    await this.db.transaction('rw', this.db.outbox, table, this.db.meta, async () => {
      const ops = await this.db.outbox.where('entityId').equals(op.entityId).toArray()
      await this.db.outbox.bulkDelete(ops.map((o) => o.operationId))
      if (remote) await table.put(normalizeRecord(op.entityType as EntityType, remote) as never)
      else await table.delete(op.entityId)
      await log(this.db, op, decision)
    })
  }

  async history(): Promise<ConflictLogEntry[]> {
    return ((await this.db.meta.get(LOG_KEY))?.value as ConflictLogEntry[] | undefined) ?? []
  }
}
