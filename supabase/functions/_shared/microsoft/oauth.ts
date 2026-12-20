// Microsoft Identity Platform — OAuth 2.0 Authorization Code + PKCE (cliente confidencial).

export const AUTHORITY = 'https://login.microsoftonline.com'
/** Tenant das contas Microsoft pessoais (MSA). */
export const MSA_TENANT_ID = '9188040d-6c67-4c5b-b112-36a304b66dad'

export const READ_SCOPES = ['offline_access', 'openid', 'profile', 'email', 'User.Read', 'Calendars.Read']
export const WRITE_SCOPES = ['offline_access', 'openid', 'profile', 'email', 'User.Read', 'Calendars.ReadWrite']

export function scopesFor(write: boolean): string[] {
  return write ? WRITE_SCOPES : READ_SCOPES
}

export interface OAuthConfig {
  clientId: string
  clientSecret: string
  redirectUri: string
  /** 'common' aceita contas pessoais e corporativas. */
  tenant: string
}

export interface TokenSet {
  accessToken: string
  refreshToken: string | null
  expiresAt: Date
  scopes: string[]
  idToken: string | null
}

export class OAuthError extends Error {
  readonly code: string
  readonly description: string
  constructor(code: string, description: string) {
    super(`${code}: ${description}`)
    this.name = 'OAuthError'
    this.code = code
    this.description = description
  }

  /** O usuário precisa reconectar (token revogado, senha trocada, consentimento retirado...). */
  get needsReauth(): boolean {
    return ['invalid_grant', 'interaction_required', 'consent_required', 'login_required'].includes(this.code)
  }
}

export function buildAuthorizeUrl(
  cfg: OAuthConfig,
  p: { state: string; codeChallenge: string; scopes: string[]; loginHint?: string; prompt?: string },
): string {
  const url = new URL(`${AUTHORITY}/${cfg.tenant}/oauth2/v2.0/authorize`)
  url.searchParams.set('client_id', cfg.clientId)
  url.searchParams.set('response_type', 'code')
  url.searchParams.set('redirect_uri', cfg.redirectUri)
  url.searchParams.set('response_mode', 'query')
  url.searchParams.set('scope', p.scopes.join(' '))
  url.searchParams.set('state', p.state)
  url.searchParams.set('code_challenge', p.codeChallenge)
  url.searchParams.set('code_challenge_method', 'S256')
  url.searchParams.set('prompt', p.prompt ?? 'select_account')
  if (p.loginHint) url.searchParams.set('login_hint', p.loginHint)
  return url.toString()
}

type Fetch = typeof fetch

async function tokenRequest(fetchFn: Fetch, cfg: OAuthConfig, params: Record<string, string>): Promise<TokenSet> {
  const body = new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params })
  const res = await fetchFn(`${AUTHORITY}/${cfg.tenant}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  })
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok || typeof json.access_token !== 'string') {
    throw new OAuthError(String(json.error ?? `http_${res.status}`), String(json.error_description ?? 'Falha na autenticação Microsoft'))
  }
  return {
    accessToken: json.access_token,
    refreshToken: typeof json.refresh_token === 'string' ? json.refresh_token : null,
    expiresAt: new Date(Date.now() + (Number(json.expires_in) || 3600) * 1000),
    scopes: String(json.scope ?? '').split(' ').filter(Boolean),
    idToken: typeof json.id_token === 'string' ? json.id_token : null,
  }
}

export function exchangeCode(fetchFn: Fetch, cfg: OAuthConfig, code: string, codeVerifier: string, scopes: string[]) {
  return tokenRequest(fetchFn, cfg, {
    grant_type: 'authorization_code',
    code,
    code_verifier: codeVerifier,
    redirect_uri: cfg.redirectUri,
    scope: scopes.join(' '),
  })
}

export function refreshAccessToken(fetchFn: Fetch, cfg: OAuthConfig, refreshToken: string, scopes: string[]) {
  return tokenRequest(fetchFn, cfg, { grant_type: 'refresh_token', refresh_token: refreshToken, scope: scopes.join(' ') })
}

export interface AccountIdentity {
  providerAccountId: string
  tenantId: string | null
  email: string
  displayName: string
  kind: 'personal' | 'work'
}

/**
 * Lê as claims do id_token. O token vem diretamente do endpoint /token por TLS
 * (canal confiável), então não é usado para autenticar o usuário do My Planner —
 * apenas para identificar a conta Microsoft conectada.
 */
export function identityFromIdToken(idToken: string): AccountIdentity {
  const [, payload] = idToken.split('.')
  if (!payload) throw new Error('id_token inválido')
  const b64 = payload.replaceAll('-', '+').replaceAll('_', '/')
  const claims = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64 + '==='.slice((b64.length + 3) % 4)), (c) => c.charCodeAt(0))))
  const tid = typeof claims.tid === 'string' ? claims.tid : null
  const id = String(claims.oid ?? claims.sub ?? '')
  if (!id) throw new Error('id_token sem identificador da conta')
  return {
    providerAccountId: id,
    tenantId: tid,
    email: String(claims.preferred_username ?? claims.email ?? ''),
    displayName: String(claims.name ?? ''),
    kind: tid === MSA_TENANT_ID ? 'personal' : 'work',
  }
}

export function hasWriteScope(scopes: string[]): boolean {
  return scopes.some((s) => /(^|\/)Calendars\.ReadWrite$/i.test(s))
}

/** Traduz erros do retorno do /authorize para mensagens ao usuário. */
export function describeAuthorizeError(error: string, description = ''): string {
  if (error === 'access_denied') return 'A conexão foi cancelada ou o consentimento foi negado.'
  if (/AADSTS65001|AADSTS90094|consent_required|admin/i.test(`${error} ${description}`)) {
    return 'A organização exige aprovação de um administrador para este aplicativo. Peça ao TI para conceder consentimento ao My Planner.'
  }
  if (/AADSTS50020|AADSTS50194/i.test(description)) return 'Esta conta não pode ser usada com este aplicativo.'
  return 'Não foi possível conectar a conta Microsoft.'
}
