// Inicia a conexão de uma conta Microsoft (OAuth 2.0 Authorization Code + PKCE).
import { corsHeaders, json } from '../_shared/http.ts'
import { pkceChallenge, randomToken } from '../_shared/microsoft/crypto.ts'
import { buildAuthorizeUrl, scopesFor } from '../_shared/microsoft/oauth.ts'
import { adminClient, authenticatedUser, oauthConfig, outlookWriteAllowed } from '../_shared/microsoft/runtime.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)
  const user = await authenticatedUser(req)
  if (!user) return json(req, { error: 'Não autenticado' }, 401)

  const body = (await req.json().catch(() => ({}))) as {
    account_kind?: string
    label?: string
    write?: boolean
    login_hint?: string
    return_path?: string
  }
  const kind = body.account_kind === 'personal' ? 'personal' : 'work'
  // Somente leitura por padrão: sem OUTLOOK_ALLOW_WRITE=on nunca pede Calendars.ReadWrite.
  const write = body.write === true && outlookWriteAllowed()
  const state = randomToken(32)
  const verifier = randomToken(48)

  const { error } = await adminClient().rpc('ms_oauth_state_put', {
    p_state: state,
    p_user_id: user.id,
    p_code_verifier: verifier,
    p_account_kind: kind,
    p_label: String(body.label ?? '').slice(0, 60),
    p_want_write: write,
    p_return_path: String(body.return_path ?? '/configuracoes/contas'),
  })
  if (error) return json(req, { error: 'Não foi possível iniciar a conexão' }, 500)

  const url = buildAuthorizeUrl(oauthConfig(), {
    state,
    codeChallenge: await pkceChallenge(verifier),
    scopes: scopesFor(write),
    loginHint: body.login_hint ? String(body.login_hint).slice(0, 320) : undefined,
  })
  return json(req, { url })
})
