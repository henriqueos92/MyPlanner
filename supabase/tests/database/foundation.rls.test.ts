import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TestDb, type TestUser } from './harness.ts'

let db: TestDb
let alice: TestUser
let bob: TestUser
let carol: TestUser
let dave: TestUser

async function personalWorkspaceOf(user: TestUser): Promise<string> {
  await db.as(user)
  const rows = await db.query<{ id: string }>(`select id from workspaces where type = 'personal'`)
  return rows[0].id
}

async function createWorkspace(owner: TestUser, name = 'Equipe'): Promise<string> {
  await db.as(owner)
  const rows = await db.query<{ id: string }>(
    `select id from create_workspace($1, 'shared')`,
    [name],
  )
  return rows[0].id
}

async function invite(actor: TestUser, ws: string, email: string, role: string): Promise<string> {
  await db.as(actor)
  const rows = await db.query<{ token: string }>(
    `select token from create_workspace_invitation($1, $2, $3::workspace_role)`,
    [ws, email, role],
  )
  return rows[0].token
}

async function addMember(owner: TestUser, ws: string, member: TestUser, role: string): Promise<void> {
  const token = await invite(owner, ws, member.email, role)
  await db.as(member)
  await db.query(`select accept_workspace_invitation($1)`, [token])
}

beforeAll(async () => {
  db = await TestDb.create()
})

afterAll(async () => {
  await db.close()
})

beforeEach(async () => {
  alice = await db.createUser(`alice-${crypto.randomUUID()}@test.local`, 'Alice')
  bob = await db.createUser(`bob-${crypto.randomUUID()}@test.local`, 'Bob')
  carol = await db.createUser(`carol-${crypto.randomUUID()}@test.local`, 'Carol')
  dave = await db.createUser(`dave-${crypto.randomUUID()}@test.local`, 'Dave')
})

describe('cadastro', () => {
  it('cria perfil, workspace pessoal (owner) e preferências', async () => {
    await db.as(alice)
    const profile = await db.query<{ full_name: string; email: string }>(
      `select full_name, email from profiles where id = $1`,
      [alice.id],
    )
    expect(profile).toEqual([{ full_name: 'Alice', email: alice.email }])

    const members = await db.query<{ role: string; type: string }>(
      `select m.role, w.type from workspace_members m join workspaces w on w.id = m.workspace_id`,
    )
    expect(members).toEqual([{ role: 'owner', type: 'personal' }])

    const settings = await db.query<{ active_workspace_id: string }>(`select active_workspace_id from planner_settings`)
    expect(settings[0].active_workspace_id).toBe(await personalWorkspaceOf(alice))
  })
})

describe('isolamento entre usuários', () => {
  it('anon não acessa nenhuma tabela', async () => {
    await db.asAnon()
    for (const table of ['profiles', 'workspaces', 'workspace_members', 'workspace_invitations', 'planner_settings']) {
      expect(await db.error(`select * from ${table}`)).toMatch(/permission denied/)
    }
  })

  it('anon não executa RPCs', async () => {
    await db.asAnon()
    expect(await db.error(`select create_workspace('X', 'shared')`)).toMatch(/permission denied/)
  })

  it('usuário não vê workspaces, membros, perfis nem preferências de outro', async () => {
    const bobWs = await personalWorkspaceOf(bob)
    await db.as(alice)
    expect(await db.query(`select * from workspaces where id = $1`, [bobWs])).toEqual([])
    expect(await db.query(`select * from workspace_members where workspace_id = $1`, [bobWs])).toEqual([])
    expect(await db.query(`select * from profiles where id = $1`, [bob.id])).toEqual([])
    expect(await db.query(`select * from planner_settings where user_id = $1`, [bob.id])).toEqual([])
  })

  it('usuário não altera workspace nem perfil de outro', async () => {
    const bobWs = await personalWorkspaceOf(bob)
    await db.as(alice)
    const updated = await db.query(`update workspaces set name = 'hack' where id = $1 returning id`, [bobWs])
    expect(updated).toEqual([])
    const updatedProfile = await db.query(`update profiles set full_name = 'hack' where id = $1 returning id`, [bob.id])
    expect(updatedProfile).toEqual([])
  })

  it('não é possível inserir workspace diretamente nem se adicionar como membro', async () => {
    const bobWs = await personalWorkspaceOf(bob)
    await db.as(alice)
    expect(
      await db.error(`insert into workspaces (name, owner_id) values ('x', $1)`, [alice.id]),
    ).toMatch(/permission denied|row-level security/)
    expect(
      await db.error(`insert into workspace_members (workspace_id, user_id, role) values ($1, $2, 'owner')`, [
        bobWs,
        alice.id,
      ]),
    ).toMatch(/permission denied|row-level security/)
  })

  it('preferências não apontam para workspace alheio', async () => {
    const bobWs = await personalWorkspaceOf(bob)
    await db.as(alice)
    expect(
      await db.error(`update planner_settings set active_workspace_id = $1 where user_id = $2`, [bobWs, alice.id]),
    ).toMatch(/row-level security/)
  })

  it('perfis de quem compartilha workspace ficam visíveis', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'viewer')
    await db.as(bob)
    const rows = await db.query<{ full_name: string }>(`select full_name from profiles where id = $1`, [alice.id])
    expect(rows).toEqual([{ full_name: 'Alice' }])
  })
})

describe('auditoria e integridade', () => {
  it('created_by vem do JWT e não pode ser falsificado', async () => {
    await db.as(alice)
    const ws = await db.query<{ created_by: string; owner_id: string }>(
      `select created_by, owner_id from create_workspace('Trabalho', 'professional')`,
    )
    expect(ws[0]).toEqual({ created_by: alice.id, owner_id: alice.id })

    // Coluna created_by não é atualizável pelo cliente.
    expect(await db.error(`update workspaces set created_by = $1`, [bob.id])).toMatch(/permission denied/)
  })

  it('versão incrementa a cada atualização', async () => {
    const ws = await createWorkspace(alice)
    await db.as(alice)
    await db.query(`update workspaces set name = 'Novo nome' where id = $1`, [ws])
    const rows = await db.query<{ version: number; updated_by: string }>(
      `select version, updated_by from workspaces where id = $1`,
      [ws],
    )
    expect(rows[0]).toEqual({ version: 2, updated_by: alice.id })
  })

  it('owner_id e deleted_at não mudam por UPDATE direto', async () => {
    const ws = await createWorkspace(alice)
    await db.as(alice)
    expect(await db.error(`update workspaces set owner_id = $1 where id = $2`, [bob.id, ws])).toMatch(
      /permission denied/,
    )
    expect(await db.error(`update workspaces set deleted_at = now() where id = $1`, [ws])).toMatch(
      /permission denied/,
    )
  })

  it('workspace pessoal não muda de tipo, não é excluído nem recebe membros', async () => {
    const ws = await personalWorkspaceOf(alice)
    await db.as(alice)
    expect(await db.error(`update workspaces set type = 'shared' where id = $1`, [ws])).toMatch(/pessoal/)
    expect(await db.error(`select delete_workspace($1)`, [ws])).toMatch(/pessoal/)
    expect(
      await db.error(`select create_workspace_invitation($1, $2, 'viewer')`, [ws, bob.email]),
    ).toMatch(/pessoal/)
  })

  it('usuário não altera o próprio e-mail no perfil', async () => {
    await db.as(alice)
    expect(await db.error(`update profiles set email = 'x@y.com' where id = $1`, [alice.id])).toMatch(
      /permission denied/,
    )
  })
})

describe('papéis e permissões', () => {
  it('viewer lê, mas não edita o workspace', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'viewer')
    await db.as(bob)
    expect(await db.query(`select id from workspaces where id = $1`, [ws])).toHaveLength(1)
    expect(await db.query(`update workspaces set name = 'x' where id = $1 returning id`, [ws])).toEqual([])
  })

  it('editor não gerencia membros nem convida', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'editor')
    await addMember(alice, ws, carol, 'viewer')
    await db.as(bob)
    expect(
      await db.query(`update workspace_members set role = 'editor' where workspace_id = $1 and user_id = $2 returning 1`, [
        ws,
        carol.id,
      ]),
    ).toEqual([])
    expect(await db.error(`select create_workspace_invitation($1, $2, 'viewer')`, [ws, dave.email])).toMatch(
      /proprietário ou administrador/,
    )
  })

  it('admin gerencia membros abaixo do seu nível', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'admin')
    await addMember(alice, ws, carol, 'viewer')
    await db.as(bob)
    const rows = await db.query(
      `update workspace_members set role = 'editor' where workspace_id = $1 and user_id = $2 returning role`,
      [ws, carol.id],
    )
    expect(rows).toEqual([{ role: 'editor' }])
  })

  it('admin não remove nem rebaixa o owner', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'admin')
    await db.as(bob)
    expect(
      await db.error(`update workspace_members set role = 'viewer' where workspace_id = $1 and user_id = $2`, [
        ws,
        alice.id,
      ]),
    ).toMatch(/proprietário/)
    expect(
      await db.error(`delete from workspace_members where workspace_id = $1 and user_id = $2`, [ws, alice.id]),
    ).toMatch(/proprietário/)
  })

  it('ninguém se promove a owner nem altera o próprio papel', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'admin')
    await db.as(bob)
    expect(
      await db.error(`update workspace_members set role = 'owner' where workspace_id = $1 and user_id = $2`, [
        ws,
        bob.id,
      ]),
    ).toMatch(/proprietário|próprio/)
  })

  it('admin não concede papel owner por convite', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'admin')
    await db.as(bob)
    expect(await db.error(`select create_workspace_invitation($1, $2, 'owner')`, [ws, dave.email])).toMatch(
      /superior/,
    )
  })

  it('membro não-owner pode sair do workspace; owner não', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'viewer')
    await db.as(bob)
    await db.query(`delete from workspace_members where workspace_id = $1 and user_id = $2`, [ws, bob.id])
    expect(await db.query(`select id from workspaces where id = $1`, [ws])).toEqual([])

    await db.as(alice)
    expect(
      await db.error(`delete from workspace_members where workspace_id = $1 and user_id = $2`, [ws, alice.id]),
    ).toMatch(/proprietário/)
  })

  it('transferência de propriedade mantém um único owner', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'editor')
    await db.as(bob)
    expect(await db.error(`select transfer_workspace_ownership($1, $2)`, [ws, bob.id])).toMatch(/proprietário/)

    await db.as(alice)
    await db.query(`select transfer_workspace_ownership($1, $2)`, [ws, bob.id])
    const roles = await db.query<{ user_id: string; role: string }>(
      `select user_id, role from workspace_members where workspace_id = $1 order by role`,
      [ws],
    )
    expect(roles).toEqual(
      expect.arrayContaining([
        { user_id: bob.id, role: 'owner' },
        { user_id: alice.id, role: 'admin' },
      ]),
    )
    const owner = await db.query<{ owner_id: string }>(`select owner_id from workspaces where id = $1`, [ws])
    expect(owner[0].owner_id).toBe(bob.id)
  })

  it('apenas o owner exclui o workspace, que some para todos', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'admin')
    await db.as(bob)
    expect(await db.error(`select delete_workspace($1)`, [ws])).toMatch(/proprietário/)
    await db.as(alice)
    await db.query(`select delete_workspace($1)`, [ws])
    expect(await db.query(`select id from workspaces where id = $1`, [ws])).toEqual([])
    await db.as(bob)
    expect(await db.query(`select id from workspaces where id = $1`, [ws])).toEqual([])
  })
})

describe('convites', () => {
  it('token não é armazenado em texto puro', async () => {
    const ws = await createWorkspace(alice)
    const token = await invite(alice, ws, bob.email, 'editor')
    await db.as(alice)
    const rows = await db.query<{ token_hash: string }>(
      `select token_hash from workspace_invitations where workspace_id = $1`,
      [ws],
    )
    expect(rows[0].token_hash).not.toBe(token)
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('convite só é aceito pelo e-mail convidado', async () => {
    const ws = await createWorkspace(alice)
    const token = await invite(alice, ws, bob.email, 'editor')
    await db.as(carol)
    expect(await db.error(`select accept_workspace_invitation($1)`, [token])).toMatch(/outro e-mail/)
    await db.as(bob)
    const accepted = await db.query<{ accept_workspace_invitation: string }>(
      `select accept_workspace_invitation($1)`,
      [token],
    )
    expect(accepted[0].accept_workspace_invitation).toBe(ws)
    const role = await db.query(`select role from workspace_members where workspace_id = $1 and user_id = $2`, [
      ws,
      bob.id,
    ])
    expect(role).toEqual([{ role: 'editor' }])
  })

  it('convite não é reutilizado, e revogado não funciona', async () => {
    const ws = await createWorkspace(alice)
    const token = await invite(alice, ws, bob.email, 'viewer')
    await db.as(bob)
    await db.query(`select accept_workspace_invitation($1)`, [token])
    expect(await db.error(`select accept_workspace_invitation($1)`, [token])).toMatch(/já utilizado/)

    const token2 = await invite(alice, ws, carol.email, 'viewer')
    await db.as(alice)
    const inv = await db.query<{ id: string }>(
      `select id from workspace_invitations where workspace_id = $1 and email = $2`,
      [ws, carol.email.toLowerCase()],
    )
    await db.query(`select revoke_workspace_invitation($1)`, [inv[0].id])
    await db.as(carol)
    expect(await db.error(`select accept_workspace_invitation($1)`, [token2])).toMatch(/revogado/)
  })

  it('convite expirado é recusado', async () => {
    const ws = await createWorkspace(alice)
    const token = await invite(alice, ws, bob.email, 'viewer')
    await db.asSystem()
    await db.query(`update workspace_invitations set expires_at = now() - interval '1 minute' where workspace_id = $1`, [
      ws,
    ])
    await db.as(bob)
    expect(await db.error(`select accept_workspace_invitation($1)`, [token])).toMatch(/expirado/)
  })

  it('membros sem papel admin não leem convites', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'editor')
    await invite(alice, ws, carol.email, 'viewer')
    await db.as(bob)
    expect(await db.query(`select * from workspace_invitations where workspace_id = $1`, [ws])).toEqual([])
  })

  it('prévia do convite expõe apenas dados mínimos e status', async () => {
    const ws = await createWorkspace(alice, 'Família')
    const token = await invite(alice, ws, bob.email, 'editor')
    await db.as(bob)
    const preview = await db.query(`select * from get_invitation_preview($1)`, [token])
    expect(preview).toEqual([
      expect.objectContaining({ workspace_name: 'Família', role: 'editor', status: 'pending' }),
    ])
    expect(await db.query(`select * from get_invitation_preview('token-invalido')`)).toEqual([])
  })
})

describe('exclusão de conta', () => {
  it('remove os dados do usuário sem afetar workspaces de outros', async () => {
    const ws = await createWorkspace(alice)
    await addMember(alice, ws, bob, 'editor')
    const bobPersonal = await personalWorkspaceOf(bob)

    await db.asSystem()
    await db.query(`delete from auth.users where id = $1`, [bob.id])

    expect(await db.query(`select 1 from profiles where id = $1`, [bob.id])).toEqual([])
    expect(await db.query(`select 1 from workspaces where id = $1`, [bobPersonal])).toEqual([])
    expect(await db.query(`select 1 from planner_settings where user_id = $1`, [bob.id])).toEqual([])
    expect(await db.query(`select 1 from workspaces where id = $1`, [ws])).toHaveLength(1)
    const members = await db.query<{ user_id: string }>(`select user_id from workspace_members where workspace_id = $1`, [ws])
    expect(members).toEqual([{ user_id: alice.id }])
  })
})

describe('limites anti-abuso', () => {
  it('no máximo 30 convites por hora por pessoa', async () => {
    const ws = await createWorkspace(alice)
    await db.as(alice)
    for (let i = 0; i < 30; i++) {
      await db.query(`select create_workspace_invitation($1, $2, 'viewer')`, [ws, `pessoa${i}-${crypto.randomUUID()}@test.local`])
    }
    expect(await db.error(`select create_workspace_invitation($1, $2, 'viewer')`, [ws, 'mais-um@test.local'])).toMatch(/Muitos convites/)
  })
})
