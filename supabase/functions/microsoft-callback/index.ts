// Callback OAuth da Microsoft (sem JWT: a autenticação é o `state` de uso único).
// Troca o código por tokens no backend, guarda-os criptografados e volta para o app.
import { describeAuthorizeError, exchangeCode, hasWriteScope, identityFromIdToken, OAuthError, scopesFor } from '../_shared/microsoft/oauth.ts'
import { adminClient, appUrl, oauthConfig, refreshCalendars, runInBackground, saveTokens, syncAccount, graphFor, type AccountRow, outlookWriteAllowed } from '../_shared/microsoft/runtime.ts'

function back(path: string, params: Record<string, string>): Response {
  const url = new URL(`${appUrl()}${path}`)
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
  return new Response(null, { status: 302, headers: { Location: url.toString(), 'Cache-Control': 'no-store' } })
}

Deno.serve(async (req) => {
  const url = new URL(req.url)
  const stateParam = url.searchParams.get('state') ?? ''
  const admin = adminClient()

  const { data: states } = await admin.rpc('ms_oauth_state_take', { p_state: stateParam })
  const state = (states as { user_id: string; code_verifier: string; account_kind: 'personal' | 'work'; label: string; want_write: boolean; return_path: string }[] | null)?.[0]
  if (!state) return back('/configuracoes/contas', { outlook: 'error', reason: 'expired' })

  const authError = url.searchParams.get('error')
  if (authError) {
    const description = url.searchParams.get('error_description') ?? ''
    const reason = authError === 'access_denied' ? 'denied' : /AADSTS65001|AADSTS90094|admin/i.test(description) ? 'admin_consent' : 'failed'
    console.warn('authorize error', authError, describeAuthorizeError(authError, description))
    return back(state.return_path, { outlook: 'error', reason })
  }

  const code = url.searchParams.get('code')
  if (!code) return back(state.return_path, { outlook: 'error', reason: 'failed' })

  try {
    const scopes = scopesFor(state.want_write)
    const tokens = await exchangeCode(fetch, oauthConfig(), code, state.code_verifier, scopes)
    if (!tokens.idToken) throw new Error('id_token ausente')
    const identity = identityFromIdToken(tokens.idToken)
    // Mesmo que a Microsoft conceda ReadWrite (consentimento antigo), o planner só escreve se a escrita estiver habilitada.
    const canWrite = hasWriteScope(tokens.scopes) && outlookWriteAllowed()

    const { data: existing } = await admin
      .from('connected_accounts')
      .select('id, label, account_kind')
      .eq('user_id', state.user_id)
      .eq('provider', 'microsoft')
      .eq('provider_account_id', identity.providerAccountId)
      .maybeSingle()

    const values = {
      user_id: state.user_id,
      provider: 'microsoft',
      provider_account_id: identity.providerAccountId,
      tenant_id: identity.tenantId,
      email: identity.email,
      display_name: identity.displayName,
      scopes: canWrite ? scopesFor(true) : scopesFor(false),
      can_write: canWrite,
      status: 'active',
      last_error: null,
    }
    let accountId: string
    if (existing) {
      accountId = existing.id as string
      const { error } = await admin.from('connected_accounts').update(values).eq('id', accountId)
      if (error) throw new Error(error.message)
    } else {
      const { data, error } = await admin
        .from('connected_accounts')
        .insert({
          ...values,
          label: state.label || (state.account_kind === 'personal' ? 'Outlook pessoal' : 'Outlook corporativo'),
          account_kind: state.account_kind,
          color: state.account_kind === 'personal' ? '#BBC9D2' : '#A3B5A5',
        })
        .select('id')
        .single()
      if (error || !data) throw new Error(error?.message ?? 'Falha ao salvar a conta')
      accountId = data.id as string
    }
    await saveTokens(admin, accountId, tokens)

    const account: AccountRow = {
      id: accountId,
      user_id: state.user_id,
      email: identity.email,
      label: '',
      account_kind: state.account_kind,
      scopes: values.scopes,
      can_write: canWrite,
      status: 'active',
    }
    await refreshCalendars(admin, account, graphFor(admin, account))
    // Primeira sincronização continua após o redirecionamento.
    runInBackground(syncAccount(admin, account, { deadline: Date.now() + 120_000 }))

    const params: Record<string, string> = { outlook: 'connected', account: accountId }
    if (state.want_write && !canWrite) params.write = 'denied'
    return back(state.return_path, params)
  } catch (e) {
    console.error('callback falhou', e instanceof OAuthError ? e.code : e)
    return back(state.return_path, { outlook: 'error', reason: e instanceof OAuthError && e.needsReauth ? 'denied' : 'failed' })
  }
})
