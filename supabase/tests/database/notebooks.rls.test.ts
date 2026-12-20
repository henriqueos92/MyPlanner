import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TestDb, type TestUser } from './harness.ts'

let db: TestDb
let alice: TestUser
let bob: TestUser
let carol: TestUser
let ws: string

type Result = { status: string; code?: string; record?: Record<string, unknown>; version?: number }

async function apply(user: TestUser, entity: string, type: string, id: string, payload: Record<string, unknown> = {}, base: number | null = null, workspace = ws) {
  await db.as(user)
  const [row] = await db.query<{ apply_operation: Result }>(`select apply_operation($1, $2, $3, $4, $5, $6, $7)`, [
    crypto.randomUUID(),
    entity,
    type,
    id,
    workspace,
    base,
    JSON.stringify(payload),
  ])
  return row.apply_operation
}

async function addMember(member: TestUser, role: string) {
  await db.as(alice)
  const [{ token }] = await db.query<{ token: string }>(`select token from create_workspace_invitation($1, $2, $3::workspace_role)`, [ws, member.email, role])
  await db.as(member)
  await db.query(`select accept_workspace_invitation($1)`, [token])
}

async function notebookWithPage(user = alice) {
  const notebook = crypto.randomUUID()
  const page = crypto.randomUUID()
  expect((await apply(user, 'notebook', 'create', notebook, { title: 'Reuniões' })).status).toBe('applied')
  expect((await apply(user, 'page', 'create', page, { notebook_id: notebook, title: 'Pauta', background: 'grid' })).status).toBe('applied')
  return { notebook, page }
}

const stroke = (page: string) => ({
  page_id: page,
  tool: 'pen',
  color: '#343A35',
  width: 2.5,
  points: [
    [10, 10, 0.5, 0],
    [20, 25, 0.6, 16],
  ],
  sort_order: 1,
})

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

describe('cadernos, páginas e traços', () => {
  it('cria a hierarquia e guarda o traço vetorial', async () => {
    const { page } = await notebookWithPage()
    const id = crypto.randomUUID()
    const r = await apply(alice, 'stroke', 'create', id, stroke(page))
    expect(r.status).toBe('applied')
    expect(r.record).toMatchObject({ page_id: page, tool: 'pen', points: [[10, 10, 0.5, 0], [20, 25, 0.6, 16]], version: 1 })
  })

  it('lote: várias operações numa chamada, com idempotência e erros isolados', async () => {
    const { page } = await notebookWithPage()
    const ops = [0, 1, 2].map((i) => ({
      operation_id: crypto.randomUUID(),
      entity_type: 'stroke',
      operation_type: 'create',
      entity_id: crypto.randomUUID(),
      workspace_id: ws,
      base_version: null,
      payload: { ...stroke(page), sort_order: i },
    }))
    ops.push({ ...ops[0], operation_id: crypto.randomUUID(), entity_id: crypto.randomUUID(), payload: { ...stroke(page), points: [] } })
    await db.as(alice)
    const [{ apply_operations: results }] = await db.query<{ apply_operations: Result[] }>(`select apply_operations($1)`, [JSON.stringify(ops)])
    expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied', 'rejected'])
    const [{ apply_operations: again }] = await db.query<{ apply_operations: Result[] }>(`select apply_operations($1)`, [JSON.stringify(ops.slice(0, 1))])
    expect(again[0]).toEqual(results[0])
    expect(await db.query(`select id from notebook_strokes where page_id = $1`, [page])).toHaveLength(3)
  })

  it('traços independentes de dois dispositivos convivem (merge sem conflito)', async () => {
    const { page } = await notebookWithPage()
    await addMember(bob, 'editor')
    expect((await apply(alice, 'stroke', 'create', crypto.randomUUID(), stroke(page))).status).toBe('applied')
    expect((await apply(bob, 'stroke', 'create', crypto.randomUUID(), stroke(page))).status).toBe('applied')
    await db.as(alice)
    expect(await db.query(`select id from notebook_strokes where page_id = $1`, [page])).toHaveLength(2)
  })

  it('mover traço com versão antiga gera conflito', async () => {
    const { page } = await notebookWithPage()
    const id = crypto.randomUUID()
    await apply(alice, 'stroke', 'create', id, stroke(page))
    await apply(alice, 'stroke', 'update', id, { points: [[50, 50, 0.5, 0]] }, 1)
    expect((await apply(alice, 'stroke', 'update', id, { points: [[90, 90, 0.5, 0]] }, 1)).status).toBe('conflict')
  })

  it('excluir caderno exclui páginas, traços e itens (tombstones)', async () => {
    const { notebook, page } = await notebookWithPage()
    const s = crypto.randomUUID()
    await apply(alice, 'stroke', 'create', s, stroke(page))
    await apply(alice, 'item', 'create', crypto.randomUUID(), { page_id: page, storage_path: `${ws}/${page}/a.png`, mime_type: 'image/png' })
    await apply(alice, 'notebook', 'delete', notebook, {}, 1)
    await db.as(alice)
    const rows = await db.query<{ t: string; deleted: boolean }>(
      `select 'page' t, deleted_at is not null deleted from notebook_pages where id = $1
       union all select 'stroke', deleted_at is not null from notebook_strokes where id = $2
       union all select 'item', deleted_at is not null from notebook_items where page_id = $1`,
      [page, s],
    )
    expect(rows.every((r) => r.deleted)).toBe(true)
  })
})

describe('permissões e integridade', () => {
  it('viewer lê mas não escreve; não-membro não vê', async () => {
    const { page } = await notebookWithPage()
    await addMember(bob, 'viewer')
    await db.as(bob)
    expect(await db.query(`select id from notebook_pages where id = $1`, [page])).toHaveLength(1)
    expect((await apply(bob, 'stroke', 'create', crypto.randomUUID(), stroke(page))).code).toBe('42501')
    await db.as(carol)
    expect(await db.query(`select id from notebook_pages where id = $1`, [page])).toEqual([])
    expect(await db.query(`select id from notebooks`)).toEqual([])
  })

  it('página e traço precisam ser do mesmo workspace', async () => {
    const { notebook, page } = await notebookWithPage()
    await db.as(alice)
    const [personal] = await db.query<{ id: string }>(`select id from workspaces where type = 'personal'`)
    expect((await apply(alice, 'page', 'create', crypto.randomUUID(), { notebook_id: notebook }, null, personal.id)).code).toBe('23503')
    expect((await apply(alice, 'stroke', 'create', crypto.randomUUID(), stroke(page), null, personal.id)).code).toBe('23503')
  })

  it('traço não troca de página e página não troca de caderno', async () => {
    const { notebook, page } = await notebookWithPage()
    const other = await notebookWithPage()
    const id = crypto.randomUUID()
    await apply(alice, 'stroke', 'create', id, stroke(page))
    expect((await apply(alice, 'stroke', 'update', id, { page_id: other.page }, 1)).status).toBe('rejected')
    expect((await apply(alice, 'page', 'update', page, { notebook_id: other.notebook }, 1)).status).toBe('rejected')
    void notebook
  })

  it('valida o formato dos traços', async () => {
    const { page } = await notebookWithPage()
    expect((await apply(alice, 'stroke', 'create', crypto.randomUUID(), { ...stroke(page), tool: 'spray' })).status).toBe('rejected')
    expect((await apply(alice, 'stroke', 'create', crypto.randomUUID(), { ...stroke(page), color: 'red' })).status).toBe('rejected')
  })
})

describe('imagens no Storage', () => {
  it('membros leem; editor envia; não-membro e caminho inválido são bloqueados', async () => {
    const { page } = await notebookWithPage()
    await addMember(bob, 'viewer')
    await db.as(alice)
    await db.query(`insert into storage.objects (bucket_id, name) values ('notebook-media', $1)`, [`${ws}/${page}/foto.png`])

    await db.as(bob)
    expect(await db.query(`select name from storage.objects where bucket_id = 'notebook-media'`)).toHaveLength(1)
    expect(await db.error(`insert into storage.objects (bucket_id, name) values ('notebook-media', $1)`, [`${ws}/${page}/b.png`])).toMatch(/row-level security/)

    await db.as(carol)
    expect(await db.query(`select name from storage.objects where bucket_id = 'notebook-media'`)).toEqual([])
    expect(await db.error(`insert into storage.objects (bucket_id, name) values ('notebook-media', $1)`, [`${ws}/x.png`])).toMatch(/row-level security/)
    expect(await db.error(`insert into storage.objects (bucket_id, name) values ('notebook-media', 'nao-uuid/x.png')`)).toMatch(/row-level security/)
  })

  it('o bucket é privado e limita tipos de arquivo', async () => {
    await db.asSystem()
    const [b] = await db.query<{ public: boolean; allowed_mime_types: string[] }>(`select public, allowed_mime_types from storage.buckets where id = 'notebook-media'`)
    expect(b.public).toBe(false)
    expect(b.allowed_mime_types).toContain('image/png')
  })
})

describe('restaurar (desfazer exclusão)', () => {
  it('restaura o mesmo traço, com versão e idempotência', async () => {
    const { page } = await notebookWithPage()
    const id = crypto.randomUUID()
    await apply(alice, 'stroke', 'create', id, stroke(page))
    const del = await apply(alice, 'stroke', 'delete', id, {}, 1)
    const restored = await apply(alice, 'stroke', 'restore', id, {}, del.version!)
    expect(restored).toMatchObject({ status: 'applied', record: { deleted_at: null, version: 3 } })
    expect((await apply(alice, 'stroke', 'restore', id, {}, 2)).status).toBe('applied')
    expect((await apply(alice, 'stroke', 'update', id, { color: '#BD716B' }, 3)).status).toBe('applied')
  })

  it('viewer não restaura', async () => {
    const { page } = await notebookWithPage()
    await addMember(bob, 'viewer')
    const id = crypto.randomUUID()
    await apply(alice, 'stroke', 'create', id, stroke(page))
    await apply(alice, 'stroke', 'delete', id, {}, 1)
    expect((await apply(bob, 'stroke', 'restore', id, {}, 2)).code).toBe('42501')
  })

  it('Diário: um por workspace, uma página por dia; o tipo não muda', async () => {
    const journal = crypto.randomUUID()
    expect((await apply(alice, 'notebook', 'create', journal, { title: 'Diário', kind: 'journal' })).status).toBe('applied')
    expect((await apply(alice, 'notebook', 'create', crypto.randomUUID(), { title: 'Outro', kind: 'journal' })).status).toBe('rejected')
    expect((await apply(alice, 'notebook', 'create', crypto.randomUUID(), { title: 'X', kind: 'agenda' })).status).toBe('rejected')
    const day = crypto.randomUUID()
    expect((await apply(alice, 'page', 'create', day, { notebook_id: journal, title: 'Hoje', page_date: '2026-12-20' })).status).toBe('applied')
    expect((await apply(alice, 'page', 'create', crypto.randomUUID(), { notebook_id: journal, page_date: '2026-12-20' })).status).toBe('rejected')
    expect((await apply(alice, 'notebook', 'update', journal, { kind: 'notebook' }, 1)).status).toBe('rejected')
    // Excluída a página, o dia pode ganhar outra.
    expect((await apply(alice, 'page', 'delete', day, {}, 1)).status).toBe('applied')
    expect((await apply(alice, 'page', 'create', crypto.randomUUID(), { notebook_id: journal, page_date: '2026-12-20' })).status).toBe('applied')
  })

  it('fonte do texto da página sincroniza e só aceita as fontes conhecidas', async () => {
    const nb = crypto.randomUUID()
    const pg = crypto.randomUUID()
    await apply(alice, 'notebook', 'create', nb, { title: 'Notas' })
    expect((await apply(alice, 'page', 'create', pg, { notebook_id: nb, body: 'Olá' })).status).toBe('applied')
    expect((await apply(alice, 'page', 'update', pg, { text_font: 'script' }, 1)).status).toBe('applied')
    expect((await apply(alice, 'page', 'update', pg, { text_font: 'comic' }, 2)).status).toBe('rejected')
    expect((await apply(bob, 'page', 'update', pg, { text_font: 'sans' }, 2)).status).not.toBe('applied')
  })

  it('imagem do caderno guarda giro e recorte, dentro dos limites', async () => {
    const nb = crypto.randomUUID()
    const pg = crypto.randomUUID()
    const it1 = crypto.randomUUID()
    await apply(alice, 'notebook', 'create', nb, { title: 'Fotos' })
    await apply(alice, 'page', 'create', pg, { notebook_id: nb })
    expect((await apply(alice, 'item', 'create', it1, { page_id: pg, storage_path: `${ws}/${pg}/b.png`, mime_type: 'image/png' })).status).toBe('applied')
    const edit = { x: 10, y: 20, w: 200, h: 150, rotation: 90, crop_x: 0.1, crop_y: 0.2, crop_w: 0.5, crop_h: 0.6 }
    expect((await apply(alice, 'item', 'update', it1, edit, 1)).status).toBe('applied')
    const [row] = await db.query<{ rotation: number; crop_w: number }>('select rotation, crop_w from notebook_items where id = $1', [it1])
    expect(row.rotation).toBe(90)
    expect(row.crop_w).toBeCloseTo(0.5)
    expect((await apply(alice, 'item', 'update', it1, { rotation: 45 }, 2)).status).toBe('rejected')
    expect((await apply(alice, 'item', 'update', it1, { crop_x: 0.8, crop_w: 0.5 }, 2)).status).toBe('rejected')
    expect((await apply(bob, 'item', 'update', it1, { rotation: 180 }, 2)).status).not.toBe('applied')
  })
})
