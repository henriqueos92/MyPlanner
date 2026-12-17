import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TestDb, type TestUser } from './harness.ts'

let db: TestDb
let alice: TestUser
let bob: TestUser
let ws: string

type Result = { status: string; code?: string; record?: Record<string, unknown>; version?: number }

async function apply(user: TestUser, entity: string, type: string, id: string, payload: Record<string, unknown> = {}, base: number | null = null, workspace = ws) {
  await db.as(user)
  const [row] = await db.query<{ apply_operation: Result }>(`select apply_operation($1, $2, $3, $4, $5, $6, $7)`, [
    crypto.randomUUID(), entity, type, id, workspace, base, JSON.stringify(payload),
  ])
  return row.apply_operation
}

async function addMember(member: TestUser, role: string) {
  await db.as(alice)
  const [{ token }] = await db.query<{ token: string }>(`select token from create_workspace_invitation($1, $2, $3::workspace_role)`, [ws, member.email, role])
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
  await db.as(alice)
  ws = (await db.query<{ id: string }>(`select id from create_workspace('Equipe', 'shared')`))[0].id
})

describe('projetos', () => {
  it('cria projeto e vincula tarefas do mesmo workspace', async () => {
    const project = crypto.randomUUID()
    expect((await apply(alice, 'project', 'create', project, { name: 'Site novo', status: 'active', due_date: '2027-03-31' })).status).toBe('applied')
    const task = crypto.randomUUID()
    const r = await apply(alice, 'task', 'create', task, { title: 'Wireframes', project_id: project })
    expect(r.record).toMatchObject({ project_id: project })
    expect((await apply(alice, 'task', 'update', task, { project_id: null }, 1)).record).toMatchObject({ project_id: null })
  })

  it('projeto de outro workspace é recusado na tarefa', async () => {
    await db.as(alice)
    const [personal] = await db.query<{ id: string }>(`select id from workspaces where type = 'personal'`)
    const project = crypto.randomUUID()
    await apply(alice, 'project', 'create', project, { name: 'Pessoal' }, null, personal.id)
    expect((await apply(alice, 'task', 'create', crypto.randomUUID(), { title: 'X', project_id: project })).code).toBe('23503')
  })

  it('responsável do projeto precisa ser membro; viewer não edita', async () => {
    expect((await apply(alice, 'project', 'create', crypto.randomUUID(), { name: 'P', owner_id: bob.id })).code).toBe('23503')
    await addMember(bob, 'viewer')
    const project = crypto.randomUUID()
    expect((await apply(alice, 'project', 'create', project, { name: 'P', owner_id: bob.id })).status).toBe('applied')
    expect((await apply(bob, 'project', 'update', project, { name: 'hack' }, 1)).code).toBe('42501')
  })
})

describe('metas', () => {
  it('progresso conclui a meta ao atingir o alvo (crescer e reduzir)', async () => {
    const up = crypto.randomUUID()
    await apply(alice, 'goal', 'create', up, { title: 'Ler 12 livros', unit: 'livros', start_value: 0, target_value: 12, current_value: 3 })
    const done = await apply(alice, 'goal', 'update', up, { current_value: 12 }, 1)
    expect(done.record?.completed_at).toBeTruthy()
    const back = await apply(alice, 'goal', 'update', up, { current_value: 11 }, 2)
    expect(back.record?.completed_at).toBeNull()

    const down = crypto.randomUUID()
    const r = await apply(alice, 'goal', 'create', down, { title: 'Peso', unit: 'kg', start_value: 85, target_value: 78, current_value: 77.5 })
    expect(r.record?.completed_at).toBeTruthy()
  })

  it('alvo igual ao início é inválido', async () => {
    expect((await apply(alice, 'goal', 'create', crypto.randomUUID(), { title: 'X', start_value: 5, target_value: 5 })).status).toBe('rejected')
  })
})

describe('hábitos (pessoais)', () => {
  it('outro membro não vê nem registra no meu hábito', async () => {
    await addMember(bob, 'admin')
    const habit = crypto.randomUUID()
    await apply(alice, 'habit', 'create', habit, { name: 'Meditar', frequency: 'daily', weekdays: [1, 2, 3, 4, 5] })
    await db.as(bob)
    expect(await db.query(`select id from planner_habits where id = $1`, [habit])).toEqual([])
    expect((await apply(bob, 'habit_log', 'create', crypto.randomUUID(), { habit_id: habit, log_date: '2026-12-16' })).code).toBe('23503')
  })

  it('um registro por dia; desmarcar e marcar de novo restaura', async () => {
    const habit = crypto.randomUUID()
    await apply(alice, 'habit', 'create', habit, { name: 'Caminhar' })
    const log = crypto.randomUUID()
    expect((await apply(alice, 'habit_log', 'create', log, { habit_id: habit, log_date: '2026-12-16' })).status).toBe('applied')
    expect((await apply(alice, 'habit_log', 'create', crypto.randomUUID(), { habit_id: habit, log_date: '2026-12-16' })).code).toBe('23505')
    await apply(alice, 'habit_log', 'delete', log, {}, 1)
    expect((await apply(alice, 'habit_log', 'restore', log, {}, 2)).status).toBe('applied')
  })

  it('dias da semana e frequência validados', async () => {
    expect((await apply(alice, 'habit', 'create', crypto.randomUUID(), { name: 'X', weekdays: [7] })).status).toBe('rejected')
    expect((await apply(alice, 'habit', 'create', crypto.randomUUID(), { name: 'X', frequency: 'weekly', times_per_week: 9 })).status).toBe('rejected')
  })
})
