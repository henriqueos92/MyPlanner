import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Supabase simulado: cada teste define as respostas.
const rpc = vi.fn()
const selectResult = { data: [] as unknown[], error: null as unknown }
vi.mock('@/infrastructure/supabase/client', () => {
  const builder = () => {
    const b: Record<string, unknown> = {}
    for (const m of ['select', 'order', 'limit', 'gte', 'or', 'eq']) b[m] = () => b
    b.maybeSingle = async () => ({ data: (selectResult.data as unknown[])[0] ?? null, error: null })
    b.then = (resolve: (v: unknown) => void) => resolve(selectResult)
    return b
  }
  return { getSupabase: () => ({ rpc, from: () => builder() }) }
})
vi.mock('@/infrastructure/sync/runtime', () => ({ requestSync: vi.fn(async () => undefined) }))

const { deleteLocalDb, openLocalDb } = await import('@/infrastructure/database/local-db')
const { syncedRepository } = await import('@/infrastructure/database/repositories/syncedRepository')
const { createSupabaseTransport } = await import('@/infrastructure/sync/SupabaseTransport')
const { pullEntity } = await import('@/infrastructure/sync/puller')
const { ConflictResolver } = await import('@/infrastructure/sync/ConflictResolver')
const { SyncQueue } = await import('@/infrastructure/sync/SyncQueue')
const { SyncEngine } = await import('@/infrastructure/sync/SyncEngine')

const USER = '33333333-3333-4333-8333-333333333333'
const WS = '44444444-4444-4444-8444-444444444444'
let db: ReturnType<typeof openLocalDb>

beforeEach(() => {
  db = openLocalDb(USER)
  rpc.mockReset()
  selectResult.data = []
})
afterEach(async () => deleteLocalDb(USER))

function engine() {
  const queue = new SyncQueue(db)
  return new SyncEngine({
    queue,
    transports: new Map(['task', 'event'].map((t) => [t, createSupabaseTransport(db)])),
    isOnline: () => true,
  })
}

describe('escrita offline-first', () => {
  it('grava localmente e na outbox na mesma operação', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'Relatório' })
    expect(await db.tasks.get(task.id)).toMatchObject({ title: 'Relatório', status: 'todo', version: 1, workspace_id: WS })
    const [op] = await db.outbox.toArray()
    expect(op).toMatchObject({ entityId: task.id, entityType: 'task', operationType: 'create', status: 'pending', payload: { title: 'Relatório' } })
  })

  it('edições em sequência usam versões-base encadeadas (sem falso conflito)', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'A' })
    await syncedRepository.update('task', task.id, { title: 'B' })
    await syncedRepository.update('task', task.id, { title: 'C' })
    const ops = await db.outbox.orderBy('createdAt').toArray()
    expect(ops.map((o) => o.baseVersion)).toEqual([null, 1, 2])
    expect((await db.tasks.get(task.id))?.version).toBe(3)
  })

  it('exclusão vira tombstone local', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'A' })
    await syncedRepository.remove('task', task.id)
    expect((await db.tasks.get(task.id))?.deleted_at).toBeTruthy()
    expect((await db.outbox.orderBy('createdAt').toArray()).at(-1)?.operationType).toBe('delete')
  })
})

describe('envio ao servidor', () => {
  it('aplicado: remove da fila e grava o registro do servidor', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'A' })
    rpc.mockResolvedValue({ data: { status: 'applied', version: 1, record: { ...task, created_by: 'server' } }, error: null })
    await engine().sync()
    expect(await db.outbox.count()).toBe(0)
    expect((await db.tasks.get(task.id))?.created_by).toBe('server')
    expect(rpc).toHaveBeenCalledWith('apply_operation', expect.objectContaining({ p_entity_id: task.id, p_operation_type: 'create' }))
  })

  it('erro de rede mantém tudo na fila e os dados locais intactos', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'Offline' })
    rpc.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } })
    await engine().sync()
    expect((await db.outbox.toArray())[0]).toMatchObject({ status: 'failed', attempts: 1 })
    expect((await db.tasks.get(task.id))?.title).toBe('Offline')
  })

  it('conflito guarda o estado remoto para a tela de resolução', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'A' })
    await db.outbox.clear()
    await syncedRepository.update('task', task.id, { title: 'Minha' })
    rpc.mockResolvedValue({ data: { status: 'conflict', remote: { ...task, title: 'Outra', version: 3 }, message: 'alterado' }, error: null })
    await engine().sync()
    const [op] = await db.outbox.toArray()
    expect(op).toMatchObject({ status: 'conflict', conflictRemote: { title: 'Outra', version: 3 } })
    expect((await db.tasks.get(task.id))?.title).toBe('Minha')
  })
})

describe('reconciliação (pull)', () => {
  it('aplica alterações remotas e tombstones, preservando registros com alterações pendentes', async () => {
    const mine = await syncedRepository.create('task', WS, { title: 'Pendente local' })
    const base = { workspace_id: WS, status: 'todo', priority: 'medium', created_at: '', deleted_at: null }
    selectResult.data = [
      { ...base, id: 'remote-1', title: 'Remota', version: 1, updated_at: '2026-12-15T10:00:00Z' },
      { ...base, id: mine.id, title: 'Servidor', version: 5, updated_at: '2026-12-15T10:01:00Z' },
      { ...base, id: 'remote-2', title: 'Apagada', version: 2, updated_at: '2026-12-15T10:02:00Z', deleted_at: '2026-12-15T10:02:00Z' },
    ]
    await pullEntity(db, 'task')
    expect((await db.tasks.get('remote-1'))?.title).toBe('Remota')
    expect((await db.tasks.get('remote-2'))?.deleted_at).toBeTruthy()
    expect((await db.tasks.get(mine.id))?.title).toBe('Pendente local')
    expect((await db.meta.get('pull-cursor:task'))?.value).toBe('2026-12-15T10:02:00Z')
  })

  it('não regride para versão mais antiga', async () => {
    await db.tasks.put({ id: 'x', workspace_id: WS, title: 'Nova', version: 4, updated_at: 'z' } as never)
    selectResult.data = [{ id: 'x', workspace_id: WS, title: 'Antiga', version: 2, updated_at: '2026-12-15T10:00:00Z' }]
    await pullEntity(db, 'task')
    expect((await db.tasks.get('x'))?.title).toBe('Nova')
  })
})

describe('resolução de conflitos', () => {
  async function conflicted() {
    const task = await syncedRepository.create('task', WS, { title: 'A' })
    await db.outbox.clear()
    await syncedRepository.update('task', task.id, { title: 'Minha' })
    await syncedRepository.update('task', task.id, { priority: 'high' })
    const ops = (await db.outbox.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const remote = { ...task, title: 'Outra', version: 7 }
    await new SyncQueue(db).markConflict(ops[0].operationId, 'alterado', remote)
    return { task, op: (await db.outbox.get(ops[0].operationId))!, remote }
  }

  it('manter minha versão reenvia sobre a versão remota e reencadeia as seguintes', async () => {
    const { op } = await conflicted()
    await new ConflictResolver(db, async () => null).keepLocal(op)
    const ops = (await db.outbox.toArray()).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    expect(ops.map((o) => [o.status, o.baseVersion])).toEqual([
      ['pending', 7],
      ['pending', 8],
    ])
    const history = await new ConflictResolver(db, async () => null).history()
    expect(history[0]).toMatchObject({ decision: 'keep-local', entityId: op.entityId })
  })

  it('usar versão do servidor descarta as pendências do registro e aplica o remoto', async () => {
    const { op, task } = await conflicted()
    await new ConflictResolver(db, async () => null).useRemote(op)
    expect(await db.outbox.count()).toBe(0)
    expect((await db.tasks.get(task.id))?.title).toBe('Outra')
  })

  it('descartar criação rejeitada remove o registro local que não existe no servidor', async () => {
    const task = await syncedRepository.create('task', WS, { title: 'Inválida' })
    const [op] = await db.outbox.toArray()
    await new ConflictResolver(db, async () => null).discard(op)
    expect(await db.tasks.get(task.id)).toBeUndefined()
    expect(await db.outbox.count()).toBe(0)
  })
})
