import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ConnectedAccountRow, ExternalCalendarRow, ExternalEventRow } from '@/infrastructure/supabase/database.types'

const invoke = vi.fn()
vi.mock('@/infrastructure/supabase/client', () => ({ getSupabase: () => ({ functions: { invoke } }) }))
vi.mock('@/infrastructure/sync/runtime', () => ({ requestSync: vi.fn(async () => undefined) }))

const { buildSources, isSourceVisible, externalToCalendarEvent, PLANNER_SOURCE_ID } = await import('@/modules/calendar/lib/sources')
const { useCalendarPrefs } = await import('@/stores/calendarPrefsStore')
const { toOutlookInput } = await import('@/services/calendar/outlookInput')
const { NO_RECURRENCE } = await import('@/modules/calendar/lib/recurrence')
const { deleteLocalDb, openLocalDb } = await import('@/infrastructure/database/local-db')
const { outlookService } = await import('@/services/outlook/outlookService')
const { createOutlookTransport } = await import('@/infrastructure/sync/OutlookTransport')
const { SyncQueue } = await import('@/infrastructure/sync/SyncQueue')
const { SyncEngine } = await import('@/infrastructure/sync/SyncEngine')
const { ConflictResolver } = await import('@/infrastructure/sync/ConflictResolver')

const account = (id: string, kind: 'personal' | 'work', p: Partial<ConnectedAccountRow> = {}) =>
  ({ id, account_kind: kind, label: kind === 'personal' ? 'Pessoal' : 'Empresa', can_write: true, status: 'active', email: `${id}@x.com`, ...p }) as ConnectedAccountRow
const calendar = (id: string, accountId: string, p: Partial<ExternalCalendarRow> = {}) =>
  ({ id, connected_account_id: accountId, name: 'Calendário', color: '#BBC9D2', can_edit: true, is_selected: true, is_default: true, ...p }) as ExternalCalendarRow

describe('origens da agenda', () => {
  const sources = buildSources(
    [account('a1', 'personal'), account('a2', 'work', { can_write: false })],
    [calendar('c1', 'a1'), calendar('c2', 'a2'), calendar('c3', 'a2', { is_selected: false })],
    'Pessoal',
  )

  it('My Planner + calendários selecionados; permissão de escrita combinada', () => {
    expect(sources.map((s) => s.id)).toEqual([PLANNER_SOURCE_ID, 'c1', 'c2', 'feriados-br'])
    // Somente leitura por padrão: nem a conta com Calendars.ReadWrite vira destino de escrita.
    expect(sources.find((s) => s.id === 'c1')?.canEdit).toBe(false)
    expect(sources.find((s) => s.id === 'c2')?.canEdit).toBe(false) // conta somente leitura
  })

  it('modos de filtro', () => {
    const vis = (mode: Parameters<typeof isSourceVisible>[0], hidden: string[] = []) =>
      sources.filter((s) => isSourceVisible(mode, hidden, s)).map((s) => s.id)
    expect(vis('all')).toEqual(['planner', 'c1', 'c2', 'feriados-br'])
    expect(vis('personal')).toEqual(['c1', 'feriados-br'])
    expect(vis('work')).toEqual(['c2', 'feriados-br'])
    expect(vis('planner')).toEqual(['planner', 'feriados-br'])
    expect(vis('custom', ['c1'])).toEqual(['planner', 'c2', 'feriados-br'])
    expect(vis('custom', ['feriados-br'])).toEqual(['planner', 'c1', 'c2'])
  })

  it('marcar/desmarcar uma origem vira seleção personalizada preservando o que estava visível', () => {
    useCalendarPrefs.setState({ sourceMode: 'work', hiddenSourceIds: [], userId: null })
    useCalendarPrefs.getState().toggleSource('planner', sources)
    const s = useCalendarPrefs.getState()
    expect(s.sourceMode).toBe('custom')
    expect(sources.filter((x) => isSourceVisible(s.sourceMode, s.hiddenSourceIds, x)).map((x) => x.id)).toEqual(['planner', 'c2', 'feriados-br'])
  })

  it('evento externo preserva a origem e não tem recorrência local', () => {
    const ev = externalToCalendarEvent(
      { id: 'e1', title: 'Reunião', description: '', location: '', starts_at: 'x', ends_at: 'y', all_day: false, timezone: 'Pacific Standard Time', series_master_id: 'S1', attendees: [], deleted_at: null } as unknown as ExternalEventRow,
      sources[2],
    )
    expect(ev.external?.source.id).toBe('c2')
    expect(ev.recurrence_rule).toBeNull()
    expect(ev.color).toBe('#BBC9D2')
    expect(ev.timezone).not.toBe('Pacific Standard Time')
  })
})

describe('conversão para o Outlook', () => {
  it('usa instantes UTC, recorrência e um único lembrete', () => {
    const r = toOutlookInput({
      title: 'Sprint',
      description: '',
      location: '',
      allDay: false,
      startDate: '2026-12-15',
      startTime: '10:00',
      endDate: '2026-12-15',
      endTime: '11:00',
      timezone: 'America/Sao_Paulo',
      recurrence: { ...NO_RECURRENCE, freq: 'weekly', byWeekday: [1] },
      categoryId: null,
      color: null,
      reminderMinutes: [30, 10],
    })
    expect(r).toMatchObject({ startsAt: '2026-12-15T13:00:00.000Z', recurrenceRule: 'FREQ=WEEKLY;INTERVAL=1;BYDAY=TU', reminderMinutes: 10 })
  })
})

describe('escrita no Outlook pela outbox', () => {
  const USER = '55555555-5555-4555-8555-555555555555'
  let db: ReturnType<typeof openLocalDb>
  beforeEach(() => {
    db = openLocalDb(USER)
    invoke.mockReset()
  })
  afterEach(async () => deleteLocalDb(USER))

  const engine = () =>
    new SyncEngine({ queue: new SyncQueue(db), transports: new Map([['outlook_event', createOutlookTransport(db)]]), isOnline: () => true })
  const input = { title: 'Cliente', description: '', location: '', allDay: false, startsAt: '2026-12-15T13:00:00.000Z', endsAt: '2026-12-15T14:00:00.000Z' }

  it('criação aparece na hora como pendente e é substituída pelo evento do Outlook', async () => {
    await outlookService.createEvent(calendar('c1', 'a1'), input)
    const [pending] = await db.externalEvents.toArray()
    expect(pending).toMatchObject({ title: 'Cliente', sync_status: 'pending', external_calendar_id: 'c1' })

    invoke.mockResolvedValue({ data: { status: 'applied', event: { ...pending, id: 'srv-1', external_event_id: 'AAMk1', sync_status: 'synced' } }, error: null })
    await engine().sync()
    const [op] = invoke.mock.calls[0]
    expect(op).toBe('outlook-write')
    expect(invoke.mock.calls[0][1].body).toMatchObject({ action: 'create', calendar_id: 'c1', input })
    expect((await db.externalEvents.toArray()).map((e) => [e.id, e.sync_status])).toEqual([['srv-1', 'synced']])
    expect(await db.outbox.count()).toBe(0)
  })

  it('falha de rede mantém pendente; somente leitura é recusado sem perder o registro', async () => {
    await outlookService.createEvent(calendar('c1', 'a1'), input)
    invoke.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } })
    await engine().sync()
    expect((await db.outbox.toArray())[0]).toMatchObject({ status: 'failed', attempts: 1 })

    await db.outbox.toCollection().modify({ status: 'pending', nextAttemptAt: null })
    invoke.mockResolvedValue({
      data: null,
      error: { message: 'x', context: new Response(JSON.stringify({ status: 'rejected', message: 'Somente leitura' }), { status: 403 }) },
    })
    await engine().sync()
    expect((await db.outbox.toArray())[0]).toMatchObject({ status: 'failed', error: 'Somente leitura' })
    expect(await db.externalEvents.count()).toBe(1)
  })

  it('conflito: manter minha versão reenvia com force; usar a do servidor descarta', async () => {
    const row = { id: 'e1', external_calendar_id: 'c1', connected_account_id: 'a1', title: 'A', series_master_id: null } as ExternalEventRow
    await db.externalEvents.put(row)
    await outlookService.updateEvent(row, input, 'this')
    invoke.mockResolvedValue({ data: null, error: { message: 'x', context: new Response(JSON.stringify({ status: 'conflict', message: 'mudou' }), { status: 409 }) } })
    await engine().sync()
    const [op] = await db.outbox.toArray()
    expect(op.status).toBe('conflict')

    await new ConflictResolver(db, async () => null).keepLocal(op)
    expect((await db.outbox.get(op.operationId))?.payload).toMatchObject({ force: true, scope: 'this' })

    await new ConflictResolver(db, async () => null).useRemote((await db.outbox.get(op.operationId))!)
    expect(await db.outbox.count()).toBe(0)
  })
})
