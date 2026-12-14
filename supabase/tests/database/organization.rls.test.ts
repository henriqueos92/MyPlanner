import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TestDb, type TestUser } from './harness.ts'

let db: TestDb
let alice: TestUser
let bob: TestUser
let carol: TestUser
let ws: string

interface OpResult {
  status: 'applied' | 'conflict' | 'rejected'
  version?: number
  record?: Record<string, unknown>
  remote?: Record<string, unknown>
  message?: string
  code?: string
}

async function apply(
  user: TestUser,
  op: {
    opId?: string
    entity: string
    type: 'create' | 'update' | 'delete'
    id: string
    workspace?: string
    base?: number | null
    payload?: Record<string, unknown>
  },
): Promise<OpResult> {
  await db.as(user)
  const rows = await db.query<{ apply_operation: OpResult }>(
    `select apply_operation($1, $2, $3, $4, $5, $6, $7)`,
    [
      op.opId ?? crypto.randomUUID(),
      op.entity,
      op.type,
      op.id,
      op.workspace ?? ws,
      op.base ?? null,
      JSON.stringify(op.payload ?? {}),
    ],
  )
  return rows[0].apply_operation
}

const event = (title = 'Reunião') => ({
  title,
  starts_at: '2026-12-15T13:00:00Z',
  ends_at: '2026-12-15T14:00:00Z',
  timezone: 'America/Sao_Paulo',
})

async function addMember(owner: TestUser, workspace: string, member: TestUser, role: string) {
  await db.as(owner)
  const [{ token }] = await db.query<{ token: string }>(
    `select token from create_workspace_invitation($1, $2, $3::workspace_role)`,
    [workspace, member.email, role],
  )
  await db.as(member)
  await db.query(`select accept_workspace_invitation($1)`, [token])
}

beforeAll(async () => {
  db = await TestDb.create()
})
afterAll(async () => db.close())

beforeEach(async () => {
  alice = await db.createUser(`alice-${crypto.randomUUID()}@test.local`, 'Alice')
  bob = await db.createUser(`bob-${crypto.randomUUID()}@test.local`, 'Bob')
  carol = await db.createUser(`carol-${crypto.randomUUID()}@test.local`, 'Carol')
  await db.as(alice)
  ws = (await db.query<{ id: string }>(`select id from create_workspace('Equipe', 'shared')`))[0].id
})

describe('apply_operation: criação, idempotência e versões', () => {
  it('cria o evento com auditoria do JWT', async () => {
    const id = crypto.randomUUID()
    const r = await apply(alice, { entity: 'event', type: 'create', id, payload: { ...event(), created_by: bob.id } })
    expect(r.status).toBe('applied')
    expect(r.version).toBe(1)
    expect(r.record).toMatchObject({ id, workspace_id: ws, created_by: alice.id, title: 'Reunião' })
  })

  it('repetir a mesma operação não duplica nem reaplica', async () => {
    const id = crypto.randomUUID()
    const opId = crypto.randomUUID()
    const a = await apply(alice, { opId, entity: 'task', type: 'create', id, payload: { title: 'Relatório' } })
    const b = await apply(alice, { opId, entity: 'task', type: 'create', id, payload: { title: 'Relatório' } })
    expect(b).toEqual(a)
    const upd = crypto.randomUUID()
    await apply(alice, { opId: upd, entity: 'task', type: 'update', id, base: 1, payload: { title: 'v2' } })
    const again = await apply(alice, { opId: upd, entity: 'task', type: 'update', id, base: 1, payload: { title: 'v2' } })
    expect(again.version).toBe(2)
    await db.as(alice)
    const [row] = await db.query<{ version: number }>(`select version from planner_tasks where id = $1`, [id])
    expect(row.version).toBe(2)
  })

  it('atualização com versão-base antiga gera conflito e preserva o remoto', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'task', type: 'create', id, payload: { title: 'Original' } })
    await apply(alice, { entity: 'task', type: 'update', id, base: 1, payload: { title: 'Dispositivo A' } })
    const r = await apply(alice, { entity: 'task', type: 'update', id, base: 1, payload: { title: 'Dispositivo B' } })
    expect(r.status).toBe('conflict')
    expect(r.remote).toMatchObject({ title: 'Dispositivo A', version: 2 })
  })

  it('exclusão lógica vira tombstone visível e não aceita edição posterior', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'event', type: 'create', id, payload: event() })
    const del = await apply(alice, { entity: 'event', type: 'delete', id, base: 1 })
    expect(del.status).toBe('applied')
    expect(del.record?.deleted_at).toBeTruthy()
    const upd = await apply(alice, { entity: 'event', type: 'update', id, base: 2, payload: { title: 'x' } })
    expect(upd.status).toBe('conflict')
    // Excluir de novo é idempotente.
    expect((await apply(alice, { entity: 'event', type: 'delete', id, base: 1 })).status).toBe('applied')
  })

  it('ignora colunas fora da lista branca', async () => {
    const id = crypto.randomUUID()
    const r = await apply(alice, {
      entity: 'task',
      type: 'create',
      id,
      payload: { title: 'T', version: 99, workspace_id: crypto.randomUUID(), deleted_at: '2020-01-01T00:00:00Z' },
    })
    expect(r.record).toMatchObject({ version: 1, workspace_id: ws, deleted_at: null })
  })

  it('valida dados (fim antes do início) e rejeita sem quebrar a fila', async () => {
    const r = await apply(alice, {
      entity: 'event',
      type: 'create',
      id: crypto.randomUUID(),
      payload: { ...event(), ends_at: '2026-12-15T12:00:00Z' },
    })
    expect(r.status).toBe('rejected')
    expect(r.code).toBe('23514')
  })

  it('entidade desconhecida é rejeitada', async () => {
    const r = await apply(alice, { entity: 'profiles', type: 'create', id: crypto.randomUUID() })
    expect(r).toMatchObject({ status: 'rejected', code: '22023' })
  })
})

describe('permissões por papel', () => {
  it('viewer lê, mas não cria nem edita', async () => {
    await addMember(alice, ws, bob, 'viewer')
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'event', type: 'create', id, payload: event() })

    await db.as(bob)
    expect(await db.query(`select id from planner_events where id = $1`, [id])).toHaveLength(1)
    const create = await apply(bob, { entity: 'event', type: 'create', id: crypto.randomUUID(), payload: event() })
    expect(create).toMatchObject({ status: 'rejected', code: '42501' })
    const upd = await apply(bob, { entity: 'event', type: 'update', id, base: 1, payload: { title: 'hack' } })
    expect(upd).toMatchObject({ status: 'rejected', code: '42501' })
  })

  it('editor cria e edita', async () => {
    await addMember(alice, ws, bob, 'editor')
    const id = crypto.randomUUID()
    expect((await apply(bob, { entity: 'task', type: 'create', id, payload: { title: 'Do editor' } })).status).toBe('applied')
    expect((await apply(alice, { entity: 'task', type: 'update', id, base: 1, payload: { status: 'done' } })).record).toMatchObject({
      status: 'done',
      updated_by: alice.id,
    })
  })

  it('não-membro não vê nem altera', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'task', type: 'create', id, payload: { title: 'Privada' } })
    await db.as(carol)
    expect(await db.query(`select id from planner_tasks where id = $1`, [id])).toEqual([])
    const r = await apply(carol, { entity: 'task', type: 'update', id, base: 1, payload: { title: 'x' } })
    expect(r).toMatchObject({ status: 'rejected', code: 'P0002' })
  })

  it('cliente não apaga fisicamente', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'task', type: 'create', id, payload: { title: 'T' } })
    await db.as(alice)
    expect(await db.error(`delete from planner_tasks where id = $1`, [id])).toMatch(/permission denied/)
  })
})

describe('integridade entre workspaces', () => {
  it('não move registro para outro workspace', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'task', type: 'create', id, payload: { title: 'T' } })
    await db.as(alice)
    const [personal] = await db.query<{ id: string }>(`select id from workspaces where type = 'personal'`)
    expect(await db.error(`update planner_tasks set workspace_id = $1 where id = $2`, [personal.id, id])).toMatch(
      /permission denied|imutável/,
    )
  })

  it('não usa categoria nem evento de outro workspace', async () => {
    await db.as(alice)
    const [personal] = await db.query<{ id: string }>(`select id from workspaces where type = 'personal'`)
    const cat = crypto.randomUUID()
    await apply(alice, { entity: 'category', type: 'create', id: cat, workspace: personal.id, payload: { name: 'Saúde' } })
    const r = await apply(alice, { entity: 'task', type: 'create', id: crypto.randomUUID(), payload: { title: 'T', category_id: cat } })
    expect(r).toMatchObject({ status: 'rejected', code: '23503' })
  })

  it('responsável precisa ser membro', async () => {
    const r = await apply(alice, {
      entity: 'task',
      type: 'create',
      id: crypto.randomUUID(),
      payload: { title: 'T', assignee_id: carol.id },
    })
    expect(r).toMatchObject({ status: 'rejected', code: '23503' })
  })

  it('id já usado em outro workspace não é sobrescrito', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'task', type: 'create', id, payload: { title: 'Original' } })
    const bobWs = (await (async () => {
      await db.as(bob)
      return db.query<{ id: string }>(`select id from workspaces where type = 'personal'`)
    })())[0].id
    const r = await apply(bob, { entity: 'task', type: 'create', id, workspace: bobWs, payload: { title: 'Sequestro' } })
    expect(r.status).toBe('rejected')
  })
})

describe('regras de domínio', () => {
  it('concluir tarefa preenche completed_at; reabrir limpa', async () => {
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'task', type: 'create', id, payload: { title: 'T' } })
    const done = await apply(alice, { entity: 'task', type: 'update', id, base: 1, payload: { status: 'done' } })
    expect(done.record?.completed_at).toBeTruthy()
    const reopened = await apply(alice, { entity: 'task', type: 'update', id, base: 2, payload: { status: 'todo' } })
    expect(reopened.record?.completed_at).toBeNull()
  })

  it('excluir a série exclui as exceções', async () => {
    const parent = crypto.randomUUID()
    const child = crypto.randomUUID()
    await apply(alice, { entity: 'event', type: 'create', id: parent, payload: { ...event(), recurrence_rule: 'FREQ=WEEKLY' } })
    await apply(alice, {
      entity: 'event',
      type: 'create',
      id: child,
      payload: { ...event('Exceção'), recurrence_parent_id: parent, original_start: '2026-12-22T13:00:00Z' },
    })
    await apply(alice, { entity: 'event', type: 'delete', id: parent, base: 1 })
    await db.as(alice)
    const [row] = await db.query<{ deleted_at: string | null }>(`select deleted_at from planner_events where id = $1`, [child])
    expect(row.deleted_at).not.toBeNull()
  })

  it('datas da tarefa precisam ser coerentes', async () => {
    const r = await apply(alice, {
      entity: 'task',
      type: 'create',
      id: crypto.randomUUID(),
      payload: { title: 'T', start_date: '2026-12-20', due_date: '2026-12-10' },
    })
    expect(r.status).toBe('rejected')
  })
})

describe('lembretes são pessoais', () => {
  it('outro membro do workspace não vê nem altera meus lembretes', async () => {
    await addMember(alice, ws, bob, 'admin')
    const id = crypto.randomUUID()
    await apply(alice, { entity: 'reminder', type: 'create', id, payload: { title: 'Pagar conta', remind_at: '2026-12-16T12:00:00Z' } })
    await db.as(bob)
    expect(await db.query(`select id from reminders where id = $1`, [id])).toEqual([])
    const r = await apply(bob, { entity: 'reminder', type: 'update', id, base: 1, payload: { title: 'x' } })
    expect(r.status).toBe('rejected')
  })

  it('viewer pode criar os próprios lembretes', async () => {
    await addMember(alice, ws, bob, 'viewer')
    const r = await apply(bob, {
      entity: 'reminder',
      type: 'create',
      id: crypto.randomUUID(),
      payload: { title: 'Meu lembrete', remind_at: '2026-12-16T12:00:00Z' },
    })
    expect(r.status).toBe('applied')
  })
})

describe('recibos de sincronização', () => {
  it('cada usuário vê apenas os próprios recibos', async () => {
    await apply(alice, { entity: 'task', type: 'create', id: crypto.randomUUID(), payload: { title: 'T' } })
    await db.as(bob)
    expect(await db.query(`select * from sync_receipts where user_id = $1`, [alice.id])).toEqual([])
  })
})
