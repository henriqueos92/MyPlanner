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
  offline: boolean
}

const ENTITY_TABLE: Record<string, string> = {
  category: 'planner_categories',
  event: 'planner_events',
  task: 'planner_tasks',
  reminder: 'reminders',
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
      planner_settings: [{ user_id: user.id, theme: 'system', accent: 'sage', active_workspace_id: wsId, week_starts_on: 0, preferences: {}, created_at: now, updated_at: now, version: 1 }],
      planner_categories: [],
      planner_events: [],
      planner_tasks: [],
      reminders: [],
      workspace_invitations: [],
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
    table.push(record)
    return { status: 'applied', version: 1, record }
  }
  if (!existing) return { status: 'rejected', message: 'Registro não encontrado', code: 'P0002' }
  if (body.p_base_version !== null && existing.version !== body.p_base_version) {
    return { status: 'conflict', remote: existing, message: 'O registro foi alterado em outro dispositivo' }
  }
  Object.assign(existing, body.p_operation_type === 'delete' ? { deleted_at: now } : payload, {
    version: (existing.version as number) + 1,
    updated_at: now,
    updated_by: state.user.id,
  })
  return { status: 'applied', version: existing.version, record: existing }
}

export async function installMockBackend(page: Page, state: MockState): Promise<void> {
  await page.route(`${MOCK_URL}/**`, async (route) => {
    if (state.offline) return route.abort('internetdisconnected')
    const req = route.request()
    const url = new URL(req.url())
    const path = url.pathname

    if (path.startsWith('/rest/v1/rpc/')) {
      const fn = path.split('/').pop()!
      const body = (req.postDataJSON() ?? {}) as Record<string, unknown>
      state.rpcCalls.push({ fn, body })
      if (fn === 'apply_operation') return json(route, applyOperation(state, body))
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

    if (path.startsWith('/auth/v1/logout')) return route.fulfill({ status: 204 })
    if (path.startsWith('/functions/v1/')) return json(route, { error: 'not found' }, 404)
    return route.fulfill({ status: 404, body: '' })
  })
}
