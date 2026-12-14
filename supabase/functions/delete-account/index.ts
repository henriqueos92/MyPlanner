// Edge Function: delete-account
// Exclui a conta do usuário autenticado. Requer service role (somente no backend).
// Bloqueia a exclusão se o usuário for proprietário de workspaces com outros membros,
// para não apagar dados de terceiros: a propriedade deve ser transferida antes.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, json } from '../_shared/http.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)

  const authorization = req.headers.get('Authorization')
  if (!authorization) return json(req, { error: 'Não autenticado' }, 401)

  const url = Deno.env.get('SUPABASE_URL')!
  const userClient = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })
  const { data: userData, error: userError } = await userClient.auth.getUser()
  if (userError || !userData.user) return json(req, { error: 'Sessão inválida' }, 401)
  const userId = userData.user.id

  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } })

  const { data: owned, error: ownedError } = await admin
    .from('workspaces')
    .select('id, name')
    .eq('owner_id', userId)
    .neq('type', 'personal')
    .is('deleted_at', null)
  if (ownedError) return json(req, { error: 'Falha ao verificar workspaces' }, 500)

  const blocking: string[] = []
  for (const ws of owned ?? []) {
    const { count } = await admin
      .from('workspace_members')
      .select('user_id', { count: 'exact', head: true })
      .eq('workspace_id', ws.id)
    if ((count ?? 0) > 1) blocking.push(ws.name)
  }
  if (blocking.length > 0) {
    return json(
      req,
      { error: `Transfira a propriedade antes de excluir a conta: ${blocking.join(', ')}.` },
      409,
    )
  }

  // ON DELETE CASCADE remove perfil, preferências, membros e workspaces próprios.
  const { error } = await admin.auth.admin.deleteUser(userId)
  if (error) return json(req, { error: 'Não foi possível excluir a conta' }, 500)
  return json(req, { ok: true })
})
