import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { TestDb, type TestUser } from './harness.ts'

let db: TestDb
let alice: TestUser
let bob: TestUser

beforeAll(async () => {
  db = await TestDb.create()
})
afterAll(async () => db.close())

beforeEach(async () => {
  alice = await db.createUser(`alice-${crypto.randomUUID()}@test.local`, 'Alice')
  bob = await db.createUser(`bob-${crypto.randomUUID()}@test.local`, 'Bob')
})

/** Simula o callback OAuth: o backend cria conta, calendário e evento. */
async function connect(user: TestUser, kind: 'personal' | 'work' = 'work') {
  await db.asService()
  const [acc] = await db.query<{ id: string }>(
    `insert into connected_accounts (user_id, provider_account_id, email, account_kind, label)
     values ($1, $2, 'conta@empresa.com', $3, 'Trabalho') returning id`,
    [user.id, crypto.randomUUID(), kind],
  )
  const [cal] = await db.query<{ id: string }>(
    `insert into external_calendars (user_id, connected_account_id, external_calendar_id, name, is_selected)
     values ($1, $2, 'AAMk-cal', 'Calendário', true) returning id`,
    [user.id, acc.id],
  )
  const [ev] = await db.query<{ id: string }>(
    `insert into external_events (user_id, connected_account_id, external_calendar_id, external_event_id, title, starts_at, ends_at)
     values ($1, $2, $3, 'AAMk-ev', 'Reunião diretoria', '2026-12-16T13:00:00Z', '2026-12-16T14:00:00Z') returning id`,
    [user.id, acc.id, cal.id],
  )
  await db.query(`select ms_tokens_put($1, 'enc-refresh', 'enc-access', now() + interval '1 hour')`, [acc.id])
  return { account: acc.id, calendar: cal.id, event: ev.id }
}

describe('isolamento das contas conectadas', () => {
  it('cada usuário vê só as próprias contas, calendários e eventos', async () => {
    const a = await connect(alice)
    await db.as(alice)
    expect(await db.query(`select id from connected_accounts`)).toHaveLength(1)
    expect(await db.query(`select id from external_events where id = $1`, [a.event])).toHaveLength(1)
    await db.as(bob)
    expect(await db.query(`select id from connected_accounts where id = $1`, [a.account])).toEqual([])
    expect(await db.query(`select id from external_calendars where id = $1`, [a.calendar])).toEqual([])
    expect(await db.query(`select id from external_events where id = $1`, [a.event])).toEqual([])
  })

  it('anon não acessa nada', async () => {
    await connect(alice)
    await db.asAnon()
    for (const t of ['connected_accounts', 'external_calendars', 'external_events', 'calendar_preferences']) {
      expect(await db.error(`select * from ${t}`)).toMatch(/permission denied/)
    }
  })

  it('cliente não cria contas nem eventos externos', async () => {
    const a = await connect(alice)
    await db.as(alice)
    expect(
      await db.error(`insert into connected_accounts (user_id, provider_account_id, account_kind) values ($1, 'x', 'work')`, [alice.id]),
    ).toMatch(/permission denied/)
    expect(
      await db.error(
        `insert into external_events (user_id, connected_account_id, external_calendar_id, external_event_id, starts_at, ends_at)
         values ($1, $2, $3, 'fake', now(), now())`,
        [alice.id, a.account, a.calendar],
      ),
    ).toMatch(/permission denied/)
    expect(await db.error(`update external_events set title = 'x' where id = $1`, [a.event])).toMatch(/permission denied/)
    expect(await db.error(`delete from external_events where id = $1`, [a.event])).toMatch(/permission denied/)
  })

  it('usuário personaliza nome, tipo e cores, mas não permissões nem status', async () => {
    const a = await connect(alice)
    await db.as(alice)
    const rows = await db.query(
      `update connected_accounts set label = 'Pessoal', account_kind = 'personal', color = '#BBC9D2' where id = $1 returning label`,
      [a.account],
    )
    expect(rows).toEqual([{ label: 'Pessoal' }])
    expect(await db.query(`update external_calendars set color = '#A3B5A5', is_selected = false where id = $1 returning id`, [a.calendar])).toHaveLength(1)
    expect(await db.error(`update connected_accounts set can_write = true where id = $1`, [a.account])).toMatch(/permission denied/)
    expect(await db.error(`update connected_accounts set status = 'active' where id = $1`, [a.account])).toMatch(/permission denied/)
    expect(await db.error(`update external_calendars set can_edit = true where id = $1`, [a.calendar])).toMatch(/permission denied/)
  })

  it('não altera conta de outro usuário', async () => {
    const a = await connect(alice)
    await db.as(bob)
    expect(await db.query(`update connected_accounts set label = 'hack' where id = $1 returning id`, [a.account])).toEqual([])
  })
})

describe('tokens e schema privado', () => {
  it('usuário não lê tokens nem chama as RPCs do backend', async () => {
    const a = await connect(alice)
    await db.as(alice)
    expect(await db.error(`select * from private.microsoft_tokens`)).toMatch(/permission denied/)
    expect(await db.error(`select * from ms_tokens_get($1)`, [a.account])).toMatch(/permission denied/)
    expect(await db.error(`select ms_tokens_put($1, 'x', 'y', now())`, [a.account])).toMatch(/permission denied/)
    expect(await db.error(`select * from ms_oauth_state_take('x')`)).toMatch(/permission denied/)
    expect(await db.error(`select ms_write_receipt_put(gen_random_uuid(), $1, '{}')`, [alice.id])).toMatch(/permission denied/)
  })

  it('link .ics: só o backend lê o link cifrado; o app não acessa nem altera', async () => {
    const a = await connect(alice)
    await db.asService()
    await db.query(`update connected_accounts set provider = 'ics' where id = $1`, [a.account])
    await db.query(`select ics_feed_put($1, 'cifrado')`, [a.account])
    const [f] = await db.query<{ url_enc: string }>(`select * from ics_feed_get($1)`, [a.account])
    expect(f.url_enc).toBe('cifrado')
    expect(await db.error(`update connected_accounts set provider = 'google' where id = $1`, [a.account])).toMatch(/check/)
    await db.as(alice)
    expect(await db.error(`select * from private.ics_feeds`)).toMatch(/permission denied/)
    expect(await db.error(`select * from ics_feed_get($1)`, [a.account])).toMatch(/permission denied/)
    expect(await db.error(`select ics_feed_put($1, 'x')`, [a.account])).toMatch(/permission denied/)
    await db.asService()
    await db.query(`delete from connected_accounts where id = $1`, [a.account])
    expect(await db.query(`select * from ics_feed_get($1)`, [a.account])).toEqual([])
  })

  it('backend lê e atualiza tokens', async () => {
    const a = await connect(alice)
    await db.asService()
    await db.query(`select ms_tokens_put($1, 'novo', null, null)`, [a.account])
    const [t] = await db.query<{ refresh_token_enc: string }>(`select * from ms_tokens_get($1)`, [a.account])
    expect(t.refresh_token_enc).toBe('novo')
  })

  it('estado OAuth é de uso único, expira e sanitiza o caminho de retorno', async () => {
    await db.asService()
    await db.query(`select ms_oauth_state_put('st1', $1, 'verifier', 'work', 'Empresa', true, 'https://evil.com')`, [alice.id])
    const first = await db.query<{ return_path: string; want_write: boolean }>(`select * from ms_oauth_state_take('st1')`)
    expect(first).toHaveLength(1)
    expect(first[0]).toMatchObject({ return_path: '/configuracoes/contas', want_write: true })
    expect(await db.query(`select * from ms_oauth_state_take('st1')`)).toEqual([])

    await db.query(`select ms_oauth_state_put('st2', $1, 'v', 'personal', '', false, '/agenda')`, [alice.id])
    await db.asSystem()
    await db.query(`update private.oauth_states set expires_at = now() - interval '1 second' where state = 'st2'`)
    await db.asService()
    expect(await db.query(`select * from ms_oauth_state_take('st2')`)).toEqual([])
  })

  it('estado de sincronização e assinaturas', async () => {
    const a = await connect(alice)
    await db.asService()
    await db.query(`select ms_sync_state_put($1, $2)`, [a.calendar, JSON.stringify({ delta_link: 'https://graph/delta?token=1', subscription_id: 'sub-1', client_state: 'segredo', subscription_expires_at: '2026-12-17T00:00:00Z' })])
    await db.query(`select ms_sync_state_put($1, $2)`, [a.calendar, JSON.stringify({ next_link: 'https://graph/next' })])
    const [s] = await db.query<{ delta_link: string; next_link: string }>(`select * from ms_sync_state_get($1)`, [a.calendar])
    expect(s).toMatchObject({ delta_link: 'https://graph/delta?token=1', next_link: 'https://graph/next' })
    expect(await db.query(`select * from ms_subscription_lookup('sub-1')`)).toEqual([{ external_calendar_id: a.calendar, client_state: 'segredo' }])
    expect(await db.query(`select external_calendar_id from ms_expiring_subscriptions('2026-12-18T00:00:00Z')`)).toHaveLength(1)
  })

  it('recibo de escrita é idempotente e por usuário', async () => {
    const op = crypto.randomUUID()
    await db.asService()
    await db.query(`select ms_write_receipt_put($1, $2, '{"status":"applied"}')`, [op, alice.id])
    await db.query(`select ms_write_receipt_put($1, $2, '{"status":"other"}')`, [op, alice.id])
    const [r] = await db.query<{ ms_write_receipt_get: { status: string } }>(`select ms_write_receipt_get($1, $2)`, [op, alice.id])
    expect(r.ms_write_receipt_get.status).toBe('applied')
    const [other] = await db.query<{ ms_write_receipt_get: unknown }>(`select ms_write_receipt_get($1, $2)`, [op, bob.id])
    expect(other.ms_write_receipt_get).toBeNull()
  })
})

describe('integridade da origem', () => {
  it('calendário e evento herdam o dono da conta', async () => {
    const a = await connect(alice)
    await db.asService()
    const [ev] = await db.query<{ user_id: string }>(
      `insert into external_events (user_id, connected_account_id, external_calendar_id, external_event_id, starts_at, ends_at)
       values ($1, $2, $3, 'outro', now(), now()) returning user_id`,
      [bob.id, a.account, a.calendar],
    )
    expect(ev.user_id).toBe(alice.id)
  })

  it('evento não pode apontar para calendário de outra conta', async () => {
    const a = await connect(alice)
    const b = await connect(alice, 'personal')
    await db.asService()
    expect(
      await db.error(
        `insert into external_events (connected_account_id, external_calendar_id, external_event_id, starts_at, ends_at)
         values ($1, $2, 'x', now(), now())`,
        [a.account, b.calendar],
      ),
    ).toMatch(/não pertence/)
  })

  it('desconectar uma conta remove só os dados dela', async () => {
    const work = await connect(alice, 'work')
    const personal = await connect(alice, 'personal')
    await db.asService()
    await db.query(`delete from connected_accounts where id = $1`, [work.account])
    expect(await db.query(`select * from ms_tokens_get($1)`, [work.account])).toEqual([])
    await db.as(alice)
    expect(await db.query(`select id from external_events where id = $1`, [work.event])).toEqual([])
    expect(await db.query(`select id from external_events where id = $1`, [personal.event])).toHaveLength(1)
  })
})

describe('preferências de calendário', () => {
  it('cada usuário grava e lê apenas as próprias', async () => {
    await db.as(alice)
    await db.query(`insert into calendar_preferences (user_id, source_mode, hidden_source_ids) values ($1, 'custom', '{planner}')`, [alice.id])
    await db.as(bob)
    expect(await db.query(`select * from calendar_preferences where user_id = $1`, [alice.id])).toEqual([])
    expect(await db.error(`insert into calendar_preferences (user_id) values ($1)`, [alice.id])).toMatch(/row-level security/)
  })
})
