// Cliente mínimo da Microsoft Graph v1.0 com renovação de token, retry e backoff.

export const GRAPH_BASE = 'https://graph.microsoft.com/v1.0'

export class GraphError extends Error {
  readonly status: number
  readonly code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'GraphError'
    this.status = status
    this.code = code
  }
}

export interface GraphClientOptions {
  fetch: typeof fetch
  /** Retorna o access token; com force=true, renova antes. */
  getAccessToken: (force?: boolean) => Promise<string>
  sleep?: (ms: number) => Promise<void>
  maxRetries?: number
}

export interface GraphRequest {
  method?: string
  body?: unknown
  headers?: Record<string, string>
}

const RETRYABLE = new Set([429, 500, 502, 503, 504])
const MAX_WAIT_MS = 30_000

export class GraphClient {
  private readonly opts: Required<GraphClientOptions>

  constructor(opts: GraphClientOptions) {
    this.opts = {
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      maxRetries: 4,
      ...opts,
    }
  }

  async request<T = unknown>(pathOrUrl: string, req: GraphRequest = {}): Promise<{ status: number; data: T | null; headers: Headers }> {
    const url = pathOrUrl.startsWith('https://') ? pathOrUrl : `${GRAPH_BASE}${pathOrUrl}`
    if (!url.startsWith(GRAPH_BASE)) throw new GraphError(400, 'invalidUrl', 'URL fora da Microsoft Graph')
    let forceRefresh = false
    let refreshed = false

    for (let attempt = 0; ; attempt++) {
      const token = await this.opts.getAccessToken(forceRefresh)
      const res = await this.opts.fetch(url, {
        method: req.method ?? 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
          ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...req.headers,
        },
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      })

      if (res.status === 401 && !refreshed) {
        refreshed = true
        forceRefresh = true
        continue
      }
      forceRefresh = false

      if (RETRYABLE.has(res.status) && attempt < this.opts.maxRetries) {
        const retryAfter = Number(res.headers.get('Retry-After'))
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * 2 ** attempt
        await this.opts.sleep(Math.min(wait, MAX_WAIT_MS))
        continue
      }

      if (res.status === 204) return { status: 204, data: null, headers: res.headers }
      const json = (await res.json().catch(() => null)) as Record<string, unknown> | null
      if (!res.ok) {
        const err = (json?.error ?? {}) as { code?: string; message?: string }
        throw new GraphError(res.status, err.code ?? `http_${res.status}`, err.message ?? `Erro ${res.status} na Microsoft Graph`)
      }
      return { status: res.status, data: json as T, headers: res.headers }
    }
  }
}
