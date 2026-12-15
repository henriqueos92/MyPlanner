import { describe, expect, it, vi } from 'vitest'
import {
  decryptSecret,
  encryptSecret,
  importTokenKey,
  pkceChallenge,
  randomToken,
  safeEqual,
  toBase64Url,
} from '../../supabase/functions/_shared/microsoft/crypto.ts'
import { syncCalendar, type SyncState, type SyncStore } from '../../supabase/functions/_shared/microsoft/delta.ts'
import { GraphClient, GraphError } from '../../supabase/functions/_shared/microsoft/graph.ts'
import { allDayToFloating, graphEventToFields, type GraphEvent } from '../../supabase/functions/_shared/microsoft/mapping.ts'
import {
  buildAuthorizeUrl,
  describeAuthorizeError,
  exchangeCode,
  hasWriteScope,
  identityFromIdToken,
  MSA_TENANT_ID,
  OAuthError,
  scopesFor,
} from '../../supabase/functions/_shared/microsoft/oauth.ts'
import { verifiedCalendarsFromNotifications } from '../../supabase/functions/_shared/microsoft/subscriptions.ts'
import {
  deleteOutlookEvent,
  rruleToGraphRecurrence,
  toGraphEventBody,
  updateOutlookEvent,
  WriteConflictError,
} from '../../supabase/functions/_shared/microsoft/writer.ts'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

function graphWith(responses: Array<Response | ((url: string, init?: RequestInit) => Response)>) {
  const calls: { url: string; init?: RequestInit }[] = []
  const fetchFn = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init })
    const next = responses.shift()
    if (!next) throw new Error('sem resposta simulada')
    return typeof next === 'function' ? next(String(url), init) : next
  }) as unknown as typeof fetch
  const getAccessToken = vi.fn(async (force?: boolean) => (force ? 'token-novo' : 'token'))
  const graph = new GraphClient({ fetch: fetchFn, getAccessToken, sleep: async () => undefined })
  return { graph, calls, getAccessToken }
}

describe('criptografia de tokens', () => {
  const key = toBase64Url(new Uint8Array(32).fill(7))

  it('cifra e decifra; dado associado errado falha', async () => {
    const k = await importTokenKey(key)
    const secret = await encryptSecret(k, 'refresh-token-123', 'conta-1')
    expect(secret).toMatch(/^v1\./)
    expect(secret).not.toContain('refresh-token-123')
    expect(await decryptSecret(k, secret, 'conta-1')).toBe('refresh-token-123')
    await expect(decryptSecret(k, secret, 'conta-2')).rejects.toThrow()
  })

  it('cada cifragem usa IV novo', async () => {
    const k = await importTokenKey(key)
    expect(await encryptSecret(k, 'x', 'a')).not.toBe(await encryptSecret(k, 'x', 'a'))
  })

  it('exige chave de 32 bytes', async () => {
    await expect(importTokenKey(toBase64Url(new Uint8Array(16)))).rejects.toThrow(/32 bytes/)
  })

  it('PKCE segue a RFC 7636', async () => {
    expect(await pkceChallenge('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
    expect(randomToken().length).toBeGreaterThanOrEqual(43)
    expect(safeEqual('abc', 'abc')).toBe(true)
    expect(safeEqual('abc', 'abd')).toBe(false)
  })
})

describe('OAuth Microsoft', () => {
  const cfg = { clientId: 'cid', clientSecret: 'sec', redirectUri: 'https://x.supabase.co/functions/v1/microsoft-callback', tenant: 'common' }

  it('URL de autorização com PKCE e escopos mínimos (sem e-mail)', () => {
    const url = new URL(buildAuthorizeUrl(cfg, { state: 's', codeChallenge: 'c', scopes: scopesFor(false) }))
    expect(url.origin + url.pathname).toBe('https://login.microsoftonline.com/common/oauth2/v2.0/authorize')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    const scope = url.searchParams.get('scope')!
    expect(scope).toContain('Calendars.Read')
    expect(scope).not.toMatch(/Mail|Contacts|Files/)
    expect(scopesFor(true)).toContain('Calendars.ReadWrite')
    expect(hasWriteScope(['https://graph.microsoft.com/Calendars.ReadWrite'])).toBe(true)
    expect(hasWriteScope(['Calendars.Read'])).toBe(false)
  })

  it('identifica conta pessoal e corporativa pelo tenant', () => {
    const token = (claims: object) => `x.${toBase64Url(new TextEncoder().encode(JSON.stringify(claims)))}.y`
    expect(identityFromIdToken(token({ sub: 's1', tid: MSA_TENANT_ID, preferred_username: 'eu@outlook.com', name: 'Eu' }))).toMatchObject({
      kind: 'personal',
      providerAccountId: 's1',
      email: 'eu@outlook.com',
    })
    expect(identityFromIdToken(token({ oid: 'o1', sub: 's1', tid: 'empresa', preferred_username: 'eu@empresa.com' }))).toMatchObject({
      kind: 'work',
      providerAccountId: 'o1',
    })
  })

  it('erro de token vira OAuthError com indicação de reconexão', async () => {
    const fetchFn = vi.fn(async () => json({ error: 'invalid_grant', error_description: 'AADSTS70008 expired' }, 400)) as unknown as typeof fetch
    const err = await exchangeCode(fetchFn, cfg, 'code', 'verifier', scopesFor(false)).catch((e) => e)
    expect(err).toBeInstanceOf(OAuthError)
    expect(err.needsReauth).toBe(true)
  })

  it('mensagens claras para consentimento negado e aprovação do administrador', () => {
    expect(describeAuthorizeError('access_denied')).toMatch(/cancelada|negado/)
    expect(describeAuthorizeError('invalid_request', 'AADSTS65001: The user or administrator has not consented')).toMatch(/administrador/)
  })
})

describe('cliente Graph', () => {
  it('respeita Retry-After em 429 e tenta de novo', async () => {
    const { graph, calls } = graphWith([json({}, 429, { 'Retry-After': '2' }), json({ ok: true })])
    const res = await graph.request<{ ok: boolean }>('/me')
    expect(res.data?.ok).toBe(true)
    expect(calls).toHaveLength(2)
  })

  it('renova o token uma vez em 401', async () => {
    const { graph, calls, getAccessToken } = graphWith([json({}, 401), json({ ok: true })])
    await graph.request('/me')
    expect(getAccessToken).toHaveBeenLastCalledWith(true)
    expect((calls[1].init!.headers as Record<string, string>).Authorization).toBe('Bearer token-novo')
  })

  it('não envia o token para fora da Graph', async () => {
    const { graph } = graphWith([])
    await expect(graph.request('https://evil.example.com/steal')).rejects.toThrow(/fora da Microsoft Graph/)
  })

  it('propaga erros com status e código', async () => {
    const { graph } = graphWith([json({ error: { code: 'ErrorAccessDenied', message: 'Acesso negado' } }, 403)])
    const err = await graph.request('/me').catch((e) => e)
    expect(err).toBeInstanceOf(GraphError)
    expect(err).toMatchObject({ status: 403, code: 'ErrorAccessDenied' })
  })
})

describe('mapeamento de eventos', () => {
  const base: GraphEvent = {
    id: 'ev1',
    subject: 'Reunião',
    start: { dateTime: '2026-12-15T13:00:00.0000000', timeZone: 'UTC' },
    end: { dateTime: '2026-12-15T14:00:00.0000000', timeZone: 'UTC' },
    originalStartTimeZone: 'E. South America Standard Time',
    webLink: 'https://outlook.office.com/x',
  }

  it('evento com horário em UTC', () => {
    expect(graphEventToFields(base)).toMatchObject({
      starts_at: '2026-12-15T13:00:00.000Z',
      ends_at: '2026-12-15T14:00:00.000Z',
      all_day: false,
      title: 'Reunião',
      web_link: 'https://outlook.office.com/x',
    })
  })

  it('dia inteiro cai na data correta mesmo vindo deslocado', () => {
    expect(allDayToFloating({ dateTime: '2026-12-25T00:00:00.0000000', timeZone: 'UTC' })).toBe('2026-12-25T00:00:00.000Z')
    expect(allDayToFloating({ dateTime: '2026-12-25T03:00:00.0000000', timeZone: 'UTC' })).toBe('2026-12-25T00:00:00.000Z') // São Paulo
    expect(allDayToFloating({ dateTime: '2026-12-24T15:00:00.0000000', timeZone: 'UTC' })).toBe('2026-12-25T00:00:00.000Z') // Tóquio
  })

  it('assunto vazio recebe título padrão; cancelado é marcado', () => {
    expect(graphEventToFields({ ...base, subject: '  ', isCancelled: true })).toMatchObject({ title: '(sem título)', is_cancelled: true })
  })

  it('recusa fuso diferente de UTC (garantia do Prefer)', () => {
    expect(() => graphEventToFields({ ...base, start: { dateTime: '2026-12-15T10:00:00', timeZone: 'Pacific Standard Time' } })).toThrow(/UTC/)
  })
})

describe('sincronização incremental (delta)', () => {
  function memoryStore(initial?: Partial<SyncState>) {
    const state: { value: SyncState | null } = {
      value: initial ? { delta_link: null, next_link: null, window_start: null, window_end: null, full_sync_started_at: null, ...initial } : null,
    }
    const events = new Map<string, { title: string; deleted: boolean }>()
    const store: SyncStore = {
      getState: async () => state.value,
      saveState: async (_id, patch) => {
        state.value = { ...(state.value ?? { delta_link: null, next_link: null, window_start: null, window_end: null, full_sync_started_at: null }), ...patch }
      },
      upsertEvents: async (_id, evs) => evs.forEach((e) => events.set(e.external_event_id, { title: e.title, deleted: false })),
      markDeleted: async (_id, ids) => ids.forEach((id) => events.has(id) && (events.get(id)!.deleted = true)),
      deleteNotSeenSince: vi.fn(async () => 0),
    }
    return { store, state, events }
  }
  const ev = (id: string, subject = id): GraphEvent => ({
    id,
    subject,
    type: 'occurrence',
    start: { dateTime: '2026-12-15T13:00:00', timeZone: 'UTC' },
    end: { dateTime: '2026-12-15T14:00:00', timeZone: 'UTC' },
  })
  const now = new Date('2026-12-14T12:00:00Z')

  it('primeira sincronização: janela, paginação, deltaLink e limpeza de órfãos', async () => {
    const { store, state, events } = memoryStore()
    const { graph, calls } = graphWith([
      json({ value: [ev('a'), ev('b')], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next?p=2' }),
      json({ value: [ev('c'), { ...ev('m'), type: 'seriesMaster' }], '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/delta?t=1' }),
    ])
    const r = await syncCalendar({ graph, store, calendarId: 'cal', externalCalendarId: 'AAMk', now })
    expect(r).toMatchObject({ complete: true, fullSync: true, upserted: 3, pages: 2 })
    expect([...events.keys()]).toEqual(['a', 'b', 'c'])
    expect(calls[0].url).toContain('/calendarView/delta?startDateTime=2026-09-15')
    expect((calls[0].init!.headers as Record<string, string>).Prefer).toContain('outlook.timezone="UTC"')
    expect(state.value).toMatchObject({ delta_link: 'https://graph.microsoft.com/v1.0/delta?t=1', next_link: null, full_sync_started_at: null })
    expect(store.deleteNotSeenSince).toHaveBeenCalledWith('cal', now.toISOString())
  })

  it('incremental: aplica alterações e exclusões a partir do deltaLink', async () => {
    const { store, events } = memoryStore({ delta_link: 'https://graph.microsoft.com/v1.0/delta?t=1', window_start: '2026-09-15T12:00:00Z' })
    events.set('a', { title: 'a', deleted: false })
    const { graph, calls } = graphWith([
      json({ value: [ev('a', 'Atualizado'), { id: 'b', '@removed': { reason: 'deleted' } }], '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/delta?t=2' }),
    ])
    const r = await syncCalendar({ graph, store, calendarId: 'cal', externalCalendarId: 'AAMk', now })
    expect(calls[0].url).toBe('https://graph.microsoft.com/v1.0/delta?t=1')
    expect(r).toMatchObject({ complete: true, fullSync: false, upserted: 1, deleted: 1 })
    expect(events.get('a')?.title).toBe('Atualizado')
    expect(store.deleteNotSeenSince).not.toHaveBeenCalled()
  })

  it('interrupção por tempo salva o nextLink e a próxima execução retoma', async () => {
    const { store, state } = memoryStore()
    const first = graphWith([json({ value: [ev('a')], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/next?p=2' })])
    const r1 = await syncCalendar({ graph: first.graph, store, calendarId: 'cal', externalCalendarId: 'AAMk', now, deadline: 0 })
    expect(r1.complete).toBe(false)
    expect(state.value?.next_link).toBe('https://graph.microsoft.com/v1.0/next?p=2')

    const second = graphWith([json({ value: [ev('b')], '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/delta?t=9' })])
    const r2 = await syncCalendar({ graph: second.graph, store, calendarId: 'cal', externalCalendarId: 'AAMk', now })
    expect(second.calls[0].url).toBe('https://graph.microsoft.com/v1.0/next?p=2')
    expect(r2.complete).toBe(true)
    expect(store.deleteNotSeenSince).toHaveBeenCalledOnce()
  })

  it('410 (estado expirado) recomeça uma sincronização completa', async () => {
    const { store } = memoryStore({ delta_link: 'https://graph.microsoft.com/v1.0/delta?old', window_start: '2026-09-15T12:00:00Z' })
    const { graph, calls } = graphWith([
      json({ error: { code: 'syncStateNotFound', message: 'expirado' } }, 410),
      json({ value: [ev('a')], '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/delta?new' }),
    ])
    const r = await syncCalendar({ graph, store, calendarId: 'cal', externalCalendarId: 'AAMk', now })
    expect(r).toMatchObject({ complete: true, fullSync: true })
    expect(calls[1].url).toContain('/calendarView/delta?startDateTime=')
  })

  it('janela antiga é deslocada com nova sincronização completa', async () => {
    const { store } = memoryStore({ delta_link: 'https://graph.microsoft.com/v1.0/delta?t=1', window_start: '2026-01-01T00:00:00Z' })
    const { graph, calls } = graphWith([json({ value: [], '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/delta?t=2' })])
    await syncCalendar({ graph, store, calendarId: 'cal', externalCalendarId: 'AAMk', now })
    expect(calls[0].url).toContain('/calendarView/delta?startDateTime=')
  })
})

describe('escrita no Outlook', () => {
  it('converte RRULE em recorrência da Graph', () => {
    expect(rruleToGraphRecurrence('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE;COUNT=10', '2026-12-14')).toEqual({
      pattern: { type: 'weekly', interval: 2, daysOfWeek: ['monday', 'wednesday'], firstDayOfWeek: 'sunday' },
      range: { type: 'numbered', startDate: '2026-12-14', numberOfOccurrences: 10 },
    })
    expect(rruleToGraphRecurrence('FREQ=MONTHLY;UNTIL=20270630T235959Z', '2026-12-15')).toMatchObject({
      pattern: { type: 'absoluteMonthly', dayOfMonth: 15 },
      range: { type: 'endDate', endDate: '2027-06-30' },
    })
  })

  it('corpo do evento: horário em UTC e dia inteiro à meia-noite', () => {
    expect(toGraphEventBody({ title: 'T', description: '', location: 'Sala', allDay: false, startsAt: '2026-12-15T13:00:00.000Z', endsAt: '2026-12-15T14:00:00.000Z' })).toMatchObject({
      subject: 'T',
      start: { dateTime: '2026-12-15T13:00:00.000', timeZone: 'UTC' },
      location: { displayName: 'Sala' },
    })
    expect(toGraphEventBody({ title: 'F', description: '', location: '', allDay: true, startsAt: '2026-12-25T00:00:00.000Z', endsAt: '2026-12-26T00:00:00.000Z' }).start).toEqual({
      dateTime: '2026-12-25T00:00:00',
      timeZone: 'UTC',
    })
  })

  it('edição usa If-Match e 412 vira conflito', async () => {
    const { graph, calls } = graphWith([json({ error: { code: 'ErrorIrresolvableConflict', message: 'mudou' } }, 412)])
    await expect(updateOutlookEvent(graph, 'ev1', { allDay: false, title: 'Novo' }, 'CK1')).rejects.toBeInstanceOf(WriteConflictError)
    expect((calls[0].init!.headers as Record<string, string>)['If-Match']).toBe('W/"CK1"')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ subject: 'Novo' })
  })

  it('exclusão de evento inexistente é idempotente', async () => {
    const { graph } = graphWith([json({ error: { code: 'ErrorItemNotFound' } }, 404)])
    await expect(deleteOutlookEvent(graph, 'ev1')).resolves.toBeUndefined()
  })
})

describe('webhooks', () => {
  it('só aceita notificações com clientState correto', async () => {
    const lookup = async (id: string) => (id === 'sub-1' ? { calendarId: 'cal-1', clientState: 'segredo' } : null)
    const calendars = await verifiedCalendarsFromNotifications(
      {
        value: [
          { subscriptionId: 'sub-1', clientState: 'segredo' },
          { subscriptionId: 'sub-1', clientState: 'errado' },
          { subscriptionId: 'desconhecida', clientState: 'segredo' },
          { subscriptionId: 'sub-1', clientState: 'segredo' },
        ],
      },
      lookup,
    )
    expect(calendars).toEqual(['cal-1'])
  })
})
