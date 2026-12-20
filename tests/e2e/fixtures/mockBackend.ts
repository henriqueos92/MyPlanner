/**
 * Backend Supabase SIMULADO, exclusivo para testes E2E de interface.
 * Intercepta as chamadas REST/RPC no navegador e mantém um estado em memória,
 * permitindo exercitar as telas autenticadas sem Docker. Não substitui os testes
 * contra o Supabase real (authenticated.spec.ts) nem os testes de RLS (PGlite).
 */
import type { Page, Route } from '@playwright/test'

export const MOCK_URL = 'http://127.0.0.1:54399'

export interface MockState {
  user: { id: string; email: string; name: string }
  tables: Record<string, Record<string, unknown>[]>
  rpcCalls: { fn: string; body: Record<string, unknown> }[]
  storage: Map<string, { body: Buffer; contentType: string }>
  functionCalls: { name: string; body: Record<string, unknown> }[]
  offline: boolean
}

const ENTITY_TABLE: Record<string, string> = {
  category: 'planner_categories',
  event: 'planner_events',
  task: 'planner_tasks',
  reminder: 'reminders',
  notebook: 'notebooks',
  page: 'notebook_pages',
  stroke: 'notebook_strokes',
  item: 'notebook_items',
  project: 'planner_projects',
  goal: 'planner_goals',
  habit: 'planner_habits',
  habit_log: 'habit_logs',
}

function b64url(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj)).toString('base64url')
}

export function createMockState(): MockState {
  const user = { id: crypto.randomUUID(), email: 'ana@teste.local', name: 'Ana Teste' }
  const wsId = crypto.randomUUID()
  const now = new Date().toISOString()
  return {
    user,
    offline: false,
    rpcCalls: [],
    functionCalls: [],
    storage: new Map(),
    tables: {
      workspaces: [
        {
          id: wsId,
          name: 'Pessoal',
          description: '',
          type: 'personal',
          color: '#536B5B',
          icon: 'user',
          owner_id: user.id,
          created_by: user.id,
          updated_by: user.id,
          created_at: now,
          updated_at: now,
          version: 1,
          deleted_at: null,
        },
      ],
      workspace_members: [{ workspace_id: wsId, user_id: user.id, role: 'owner', invited_by: null, created_at: now, updated_at: now, version: 1 }],
      profiles: [{ id: user.id, email: user.email, full_name: user.name, avatar_url: null, timezone: 'America/Sao_Paulo', locale: 'pt-BR', created_at: now, updated_at: now, version: 1 }],
      planner_settings: [{ user_id: user.id, theme: 'system', accent: 'terracotta', active_workspace_id: wsId, week_starts_on: 0, preferences: {}, created_at: now, updated_at: now, version: 1 }],
      planner_categories: [],
      planner_events: [],
      planner_tasks: [],
      reminders: [],
      workspace_invitations: [],
      connected_accounts: [],
      external_calendars: [],
      external_events: [],
      calendar_preferences: [],
      notebooks: [],
      notebook_pages: [],
      notebook_strokes: [],
      notebook_items: [],
      planner_projects: [],
      planner_goals: [],
      planner_habits: [],
      habit_logs: [],
    },
  }
}

/** Sessão válida no armazenamento do cliente Supabase (chave `my-planner-auth`). */
export async function signInMock(page: Page, state: MockState): Promise<void> {
  const exp = Math.floor(Date.now() / 1000) + 3600
  const token = `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url({ sub: state.user.id, email: state.user.email, role: 'authenticated', exp })}.sig`
  const session = {
    access_token: token,
    refresh_token: 'mock-refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: exp,
    user: {
      id: state.user.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: state.user.email,
      user_metadata: { full_name: state.user.name },
      app_metadata: {},
      created_at: new Date().toISOString(),
    },
  }
  await page.addInitScript((value) => {
    if (!localStorage.getItem('my-planner-auth')) localStorage.setItem('my-planner-auth', value)
  }, JSON.stringify(session))
}

function json(route: Route, body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

function applyOperation(state: MockState, body: Record<string, unknown>) {
  const table = state.tables[ENTITY_TABLE[body.p_entity_type as string]]
  const id = body.p_entity_id as string
  const payload = (body.p_payload ?? {}) as Record<string, unknown>
  const now = new Date().toISOString()
  const existing = table.find((r) => r.id === id)
  if (body.p_operation_type === 'create') {
    if (existing) return { status: 'applied', version: existing.version, record: existing }
    const record = { ...payload, id, workspace_id: body.p_workspace_id, created_by: state.user.id, updated_by: state.user.id, created_at: now, updated_at: now, version: 1, deleted_at: null }
    if (body.p_entity_type === 'goal') goalCompletion(record)
    if (body.p_entity_type === 'task') taskCompletion(record)
    table.push(record)
    return { status: 'applied', version: 1, record }
  }
  if (!existing) return { status: 'rejected', message: 'Registro não encontrado', code: 'P0002' }
  if (body.p_base_version !== null && existing.version !== body.p_base_version) {
    return { status: 'conflict', remote: existing, message: 'O registro foi alterado em outro dispositivo' }
  }
  const patch =
    body.p_operation_type === 'delete' ? { deleted_at: now } : body.p_operation_type === 'restore' ? { deleted_at: null } : payload
  Object.assign(existing, patch, {
    version: (existing.version as number) + 1,
    updated_at: now,
    updated_by: state.user.id,
  })
  if (body.p_entity_type === 'goal') goalCompletion(existing)
  if (body.p_entity_type === 'task') taskCompletion(existing)
  return { status: 'applied', version: existing.version, record: existing }
}

/** Espelha o trigger de conclusão de tarefas (completed_at acompanha o status). */
function taskCompletion(t: Record<string, unknown>) {
  if (t.status === 'done') t.completed_at = t.completed_at ?? new Date().toISOString()
  else t.completed_at = null
}

/** Espelha o trigger private.sync_goal_completion. */
function goalCompletion(g: Record<string, unknown>) {
  const [s, c, t] = [g.start_value, g.current_value, g.target_value].map(Number)
  const reached = (t > s && c >= t) || (t < s && c <= t)
  g.completed_at = reached ? (g.completed_at ?? new Date().toISOString()) : null
}

export async function installMockBackend(
  page: Page,
  state: MockState,
  opts: { isOffline?: () => boolean } = {},
): Promise<void> {
  const offline = opts.isOffline ?? (() => state.offline)
  await page.route(`${MOCK_URL}/**`, async (route) => {
    if (offline()) return route.abort('internetdisconnected')
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname

    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop()!
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>
      state.rpcCalls.push({ fn, body })
      if (fn === 'apply_operation') return json(route, applyOperation(state, body))
      if (fn === 'apply_operations') {
        const ops = body.p_operations as Record<string, unknown>[]
        return json(
          route,
          ops.map((op) =>
            applyOperation(state, {
              p_entity_type: op.entity_type,
              p_operation_type: op.operation_type,
              p_entity_id: op.entity_id,
              p_workspace_id: op.workspace_id,
              p_base_version: op.base_version,
              p_payload: op.payload,
            }),
          ),
        )
      }
      return json(route, null)
    }

    if (path.startsWith('/rest/v1/')) {
      const table = path.replace('/rest/v1/', '')
      const rows = state.tables[table] ?? []
      const single = (req.headers()['accept'] ?? '').includes('vnd.pgrst.object')
      if (req.method() === 'GET' || req.method() === 'HEAD') {
        let result = rows
        const id = url.searchParams.get('id')
        if (id?.startsWith('eq.')) result = rows.filter((r) => r.id === id.slice(3))
        return json(route, single ? (result[0] ?? null) : result)
      }
      if (req.method() === 'PATCH') {
        const patch = req.postDataJSON() as Record<string, unknown>
        for (const r of rows) Object.assign(r, patch)
        return json(route, single ? rows[0] : rows)
      }
      return json(route, [])
    }

    if (path.startsWith('/storage/v1/object/')) {
      const key = decodeURIComponent(path.replace(/^\/storage\/v1\/object\/(authenticated\/)?notebook-media\//, ''))
      if (req.method() === 'POST' || req.method() === 'PUT') {
        if (state.storage.has(key)) return json(route, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' }, 409)
        state.storage.set(key, { body: req.postDataBuffer() ?? Buffer.alloc(0), contentType: req.headers()['content-type'] ?? 'image/jpeg' })
        return json(route, { Key: `notebook-media/${key}` })
      }
      const file = state.storage.get(key)
      if (!file) return json(route, { statusCode: '404', error: 'not_found', message: 'Object not found' }, 404)
      return route.fulfill({ status: 200, contentType: file.contentType, body: file.body })
    }
    if (path.startsWith('/auth/v1/logout')) return route.fulfill({ status: 204 })
    if (path.startsWith('/functions/v1/')) {
      const name = path.split('/').pop()!
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>
      state.functionCalls.push({ name, body })
      return handleFunction(route, state, name, body)
    }
    return route.fulfill({ status: 404, body: '' })
  })
}

/** Edge Functions simuladas (Outlook). */
function handleFunction(route: Route, state: MockState, name: string, body: Record<string, unknown>) {
  const t = state.tables
  switch (name) {
    case 'microsoft-auth':
      return json(route, { url: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=e2e' })
    case 'ics-connect': {
      // Simula o servidor: valida o link, cria a "conta" de link e importa um compromisso.
      if (!String(body.url ?? '').includes('outlook.office365.com'))
        return json(route, { error: 'Por enquanto são aceitos links do Outlook, Google Agenda e iCloud.' }, 400)
      const now = new Date().toISOString()
      const accountId = crypto.randomUUID()
      const calendarId = crypto.randomUUID()
      const audit = { created_at: now, updated_at: now, version: 1 }
      t.connected_accounts.push({
        id: accountId, user_id: state.user.id, provider: 'ics', provider_account_id: 'hash', tenant_id: null, email: '',
        display_name: 'Calendário', label: body.label, account_kind: body.account_kind, color: '#BFCFDC', scopes: [],
        can_write: false, status: 'active', last_error: null, last_synced_at: now, ...audit,
      })
      t.external_calendars.push({
        id: calendarId, user_id: state.user.id, connected_account_id: accountId, external_calendar_id: 'ics', name: 'Calendário',
        color: '#BFCFDC', provider_color: null, owner_email: '', is_default: true, can_edit: false, is_selected: true,
        sync_status: 'ok', sync_error: null, last_synced_at: now, ...audit,
      })
      const start = new Date()
      start.setHours(10, 0, 0, 0)
      t.external_events.push({
        id: crypto.randomUUID(), user_id: state.user.id, connected_account_id: accountId, external_calendar_id: calendarId,
        provider: 'ics', external_event_id: 'daily::1', series_master_id: null, ical_uid: 'daily', event_type: 'singleInstance',
        title: 'Reunião do link ICS', location: '', description: '', starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 3_600_000).toISOString(), all_day: false, timezone: 'UTC', is_cancelled: false,
        show_as: 'busy', organizer: null, attendees: [], web_link: null, online_meeting_url: null, change_key: null,
        original_updated_at: null, sync_status: 'synced', deleted_at: null, ...audit,
      })
      return json(route, { account_id: accountId, name: 'Calendário', events: 1, truncated: false })
    }
    case 'outlook-sync':
      return json(route, { results: t.connected_accounts.map((a) => ({ accountId: a.id, ok: true, calendars: [] })) })
    case 'outlook-disconnect': {
      const id = body.account_id
      t.connected_accounts = t.connected_accounts.filter((a) => a.id !== id)
      t.external_calendars = t.external_calendars.filter((c) => c.connected_account_id !== id)
      t.external_events = t.external_events.filter((e) => e.connected_account_id !== id)
      return json(route, { ok: true })
    }
    case 'outlook-write': {
      const now = new Date().toISOString()
      if (body.action === 'create') {
        const cal = t.external_calendars.find((c) => c.id === body.calendar_id)
        if (!cal?.can_edit) return json(route, { status: 'rejected', message: 'Somente leitura' }, 403)
        const input = body.input as Record<string, unknown>
        const event = {
          id: crypto.randomUUID(),
          user_id: state.user.id,
          connected_account_id: cal.connected_account_id,
          external_calendar_id: cal.id,
          provider: 'microsoft',
          external_event_id: `AAMk-${crypto.randomUUID()}`,
          series_master_id: null,
          ical_uid: null,
          event_type: 'singleInstance',
          title: input.title,
          location: input.location,
          description: input.description,
          starts_at: input.startsAt,
          ends_at: input.endsAt,
          all_day: input.allDay,
          timezone: 'UTC',
          is_cancelled: false,
          show_as: 'busy',
          organizer: null,
          attendees: [],
          web_link: 'https://outlook.office.com/calendar/item/e2e',
          online_meeting_url: null,
          change_key: 'ck1',
          original_updated_at: now,
          sync_status: 'synced',
          created_at: now,
          updated_at: now,
          version: 1,
          deleted_at: null,
        }
        t.external_events.push(event)
        return json(route, { status: 'applied', event })
      }
      const ev = t.external_events.find((e) => e.id === body.event_id)
      if (!ev) return json(route, { status: 'rejected', message: 'Evento não encontrado' }, 404)
      if (body.action === 'delete') {
        ev.deleted_at = now
        ev.updated_at = now
        return json(route, { status: 'applied' })
      }
      const input = body.input as Record<string, unknown>
      Object.assign(ev, { title: input.title, location: input.location, starts_at: input.startsAt, ends_at: input.endsAt, updated_at: now })
      return json(route, { status: 'applied', event: ev })
    }
    default:
      return json(route, { error: 'not found' }, 404)
  }
}

/** Duas contas: pessoal (leitura e escrita) e corporativa (somente leitura), com eventos hoje. */
export function seedOutlook(state: MockState) {
  const now = new Date().toISOString()
  const at = (h: number) => {
    const d = new Date()
    d.setHours(h, 0, 0, 0)
    return d.toISOString()
  }
  const acc = (id: string, kind: 'personal' | 'work', label: string, canWrite: boolean) => ({
    id, user_id: state.user.id, provider: 'microsoft', provider_account_id: id, tenant_id: null, email: `${id}@exemplo.com`,
    display_name: label, label, account_kind: kind, color: kind === 'personal' ? '#BBC9D2' : '#A3B5A5', scopes: [], can_write: canWrite,
    status: 'active', last_error: null, last_synced_at: now, created_at: now, updated_at: now, version: 1,
  })
  const cal = (id: string, accountId: string, color: string, canEdit: boolean) => ({
    id, user_id: state.user.id, connected_account_id: accountId, external_calendar_id: `ext-${id}`, name: 'Calendário', color,
    provider_color: null, owner_email: '', is_default: true, can_edit: canEdit, is_selected: true, sync_status: 'ok', sync_error: null,
    last_synced_at: now, created_at: now, updated_at: now, version: 1,
  })
  const ev = (id: string, accountId: string, calendarId: string, title: string, h: number) => ({
    id, user_id: state.user.id, connected_account_id: accountId, external_calendar_id: calendarId, provider: 'microsoft',
    external_event_id: `AAMk-${id}`, series_master_id: null, ical_uid: null, event_type: 'singleInstance', title, location: '',
    description: '', starts_at: at(h), ends_at: at(h + 1), all_day: false, timezone: 'UTC', is_cancelled: false, show_as: 'busy',
    organizer: null, attendees: [], web_link: `https://outlook.office.com/calendar/item/${id}`, online_meeting_url: null,
    change_key: 'ck', original_updated_at: now, sync_status: 'synced', created_at: now, updated_at: now, version: 1, deleted_at: null,
  })
  state.tables.connected_accounts = [acc('acc-p', 'personal', 'Outlook pessoal', true), acc('acc-w', 'work', 'Empresa', false)]
  state.tables.external_calendars = [cal('cal-p', 'acc-p', '#BBC9D2', true), cal('cal-w', 'acc-w', '#A3B5A5', false)]
  state.tables.external_events = [
    ev('ev-p', 'acc-p', 'cal-p', 'Dentista', 9),
    ev('ev-w', 'acc-w', 'cal-w', 'Reunião de diretoria', 11),
  ]
}
