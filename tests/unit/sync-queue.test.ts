import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteLocalDb, openLocalDb, type PlannerLocalDb } from '@/infrastructure/database/local-db'
import { MAX_ATTEMPTS, SyncQueue, backoffDelay } from '@/infrastructure/sync/SyncQueue'
import { SyncEngine, type SyncRunStatus } from '@/infrastructure/sync/SyncEngine'
import type { OutboxOperation, PushResult, SyncTransport } from '@/infrastructure/sync/types'

const USER = '11111111-1111-4111-8111-111111111111'
let db: PlannerLocalDb
let clock: Date
let queue: SyncQueue

beforeEach(() => {
  db = openLocalDb(USER)
  clock = new Date('2026-12-14T12:00:00Z')
  queue = new SyncQueue(db, () => clock)
})

afterEach(async () => {
  await deleteLocalDb(USER)
})

const input = (entityId = crypto.randomUUID()) => ({
  entityId,
  entityType: 'task',
  operationType: 'update' as const,
  workspaceId: 'ws',
  payload: { title: 'x' },
  baseVersion: 3,
})

describe('SyncQueue', () => {
  it('persiste a operação com UUID próprio e status pending', async () => {
    const op = await queue.enqueue(input())
    expect(op.operationId).toMatch(/^[0-9a-f-]{36}$/)
    const stored = await db.outbox.get(op.operationId)
    expect(stored).toMatchObject({ status: 'pending', attempts: 0, baseVersion: 3 })
  })

  it('entrega em ordem de criação, mesmo no mesmo milissegundo', async () => {
    const a = await queue.enqueue(input())
    const b = await queue.enqueue(input())
    expect(b.createdAt > a.createdAt).toBe(true)
    expect((await queue.ready()).map((o) => o.operationId)).toEqual([a.operationId, b.operationId])
  })

  it('só remove após confirmação', async () => {
    const op = await queue.enqueue(input())
    await queue.markProcessing(op.operationId)
    expect(await db.outbox.count()).toBe(1)
    await queue.markCompleted(op.operationId)
    expect(await db.outbox.count()).toBe(0)
  })

  it('aplica backoff exponencial em falhas', async () => {
    const op = await queue.enqueue(input())
    await queue.markFailed(op.operationId, 'rede')
    expect(await queue.ready()).toHaveLength(0)
    clock = new Date(clock.getTime() + backoffDelay(1))
    expect(await queue.ready()).toHaveLength(1)
    expect(backoffDelay(10)).toBe(5 * 60_000)
  })

  it('falha permanente não é reenviada automaticamente, mas não é descartada', async () => {
    const op = await queue.enqueue(input())
    await queue.markFailed(op.operationId, 'inválido', true)
    clock = new Date(clock.getTime() + 60 * 60_000)
    expect(await queue.ready()).toHaveLength(0)
    const stored = await db.outbox.get(op.operationId)
    expect(stored).toMatchObject({ status: 'failed', attempts: MAX_ATTEMPTS, error: 'inválido' })
    await queue.retry(op.operationId)
    expect(await queue.ready()).toHaveLength(1)
  })

  it('recupera operações interrompidas durante o envio', async () => {
    const op = await queue.enqueue(input())
    await queue.markProcessing(op.operationId)
    expect(await queue.recoverInterrupted()).toBe(1)
    expect((await db.outbox.get(op.operationId))?.status).toBe('pending')
  })
})

describe('SyncEngine', () => {
  function engineWith(push: (op: OutboxOperation) => Promise<PushResult>, online = () => true) {
    const statuses: SyncRunStatus[] = []
    const transport: SyncTransport = { push }
    const engine = new SyncEngine({
      queue,
      transports: new Map([['task', transport]]),
      isOnline: online,
      onStatus: (s) => statuses.push(s),
    })
    return { engine, statuses }
  }

  it('envia e confirma operações aplicadas', async () => {
    await queue.enqueue(input())
    const { engine, statuses } = engineWith(async () => ({ status: 'applied' }))
    await engine.sync()
    expect(await db.outbox.count()).toBe(0)
    expect(statuses.at(-1)).toMatchObject({ phase: 'idle', pending: 0 })
  })

  it('não sobrescreve conflitos: mantém a operação como conflict', async () => {
    const op = await queue.enqueue(input())
    const { engine, statuses } = engineWith(async () => ({ status: 'conflict', message: 'versão 4 no servidor' }))
    await engine.sync()
    expect((await db.outbox.get(op.operationId))?.status).toBe('conflict')
    expect(statuses.at(-1)?.conflicts).toBe(1)
  })

  it('mantém a operação na fila em erro de rede', async () => {
    const op = await queue.enqueue(input())
    const { engine, statuses } = engineWith(async () => {
      throw new Error('Failed to fetch')
    })
    await engine.sync()
    expect(await db.outbox.get(op.operationId)).toMatchObject({ status: 'failed', attempts: 1 })
    expect(statuses.at(-1)?.phase).toBe('error')
  })

  it('offline: não tenta enviar', async () => {
    await queue.enqueue(input())
    let calls = 0
    const { engine, statuses } = engineWith(
      async () => {
        calls++
        return { status: 'applied' }
      },
      () => false,
    )
    await engine.sync()
    expect(calls).toBe(0)
    expect(statuses.at(-1)).toMatchObject({ phase: 'offline', pending: 1 })
  })

  it('operações de módulos sem transporte permanecem na fila', async () => {
    await queue.enqueue({ ...input(), entityType: 'note' })
    const { engine } = engineWith(async () => ({ status: 'applied' }))
    await engine.sync()
    expect(await db.outbox.count()).toBe(1)
  })

  it('execuções concorrentes não enviam a mesma operação duas vezes', async () => {
    await queue.enqueue(input())
    let calls = 0
    const { engine } = engineWith(async () => {
      calls++
      await new Promise((r) => setTimeout(r, 5))
      return { status: 'applied' }
    })
    await Promise.all([engine.sync(), engine.sync(), engine.sync()])
    expect(calls).toBe(1)
  })
})

describe('isolamento do banco local por usuário', () => {
  it('cada usuário tem um banco próprio', async () => {
    const other = '22222222-2222-4222-8222-222222222222'
    await queue.enqueue(input())
    const otherDb = openLocalDb(other)
    expect(otherDb.name).not.toBe(db.name)
    expect(await otherDb.outbox.count()).toBe(0)
    await deleteLocalDb(other)
  })

  it('rejeita identificadores inválidos no nome do banco', () => {
    expect(() => openLocalDb('../../etc')).toThrow()
  })
})

describe('várias abas', () => {
  it('com o lock ocupado por outra aba, não envia nada', async () => {
    const original = navigator.locks
    let calls = 0
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: async (_n: string, _o: unknown, cb: (lock: unknown) => Promise<void>) => cb(null) },
    })
    try {
      await queue.enqueue(input())
      const engine = new SyncEngine({
        queue,
        transports: new Map([['task', { push: async () => (calls++, { status: 'applied' as const }) }]]),
        isOnline: () => true,
        lockName: 'teste',
      })
      await engine.sync()
      expect(calls).toBe(0)
      expect(await db.outbox.count()).toBe(1)
    } finally {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: original })
    }
  })

  it('com o lock livre, sincroniza normalmente', async () => {
    const original = navigator.locks
    Object.defineProperty(navigator, 'locks', {
      configurable: true,
      value: { request: async (_n: string, _o: unknown, cb: (lock: unknown) => Promise<void>) => cb({ name: 'teste' }) },
    })
    try {
      await queue.enqueue(input())
      const engine = new SyncEngine({
        queue,
        transports: new Map([['task', { push: async () => ({ status: 'applied' as const }) }]]),
        isOnline: () => true,
        lockName: 'teste',
      })
      await engine.sync()
      expect(await db.outbox.count()).toBe(0)
    } finally {
      Object.defineProperty(navigator, 'locks', { configurable: true, value: original })
    }
  })
})

describe('reconexão', () => {
  it('zera o backoff das falhas transitórias, mas não das definitivas', async () => {
    const t = await queue.enqueue(input())
    const p = await queue.enqueue(input())
    await queue.markFailed(t.operationId, 'rede')
    await queue.markFailed(p.operationId, 'inválido', true)
    expect((await queue.ready()).length).toBe(0)
    expect(await queue.resetBackoff()).toBe(1)
    expect((await queue.ready()).map((o) => o.operationId)).toEqual([t.operationId])
  })
})
