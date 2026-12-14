// Edge Function: invite-member
// Cria um convite de workspace com as permissões do PRÓPRIO usuário (RLS/RPC
// validam papel e escalonamento) e, se configurado, envia o e-mail via Resend.
// O token só é devolvido a quem tem permissão para convidar.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders, escapeHtml, json } from '../_shared/http.ts'

const ROLES = new Set(['admin', 'editor', 'viewer'])
const ROLE_LABEL: Record<string, string> = { admin: 'administrador', editor: 'editor', viewer: 'leitor' }

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) })
  if (req.method !== 'POST') return json(req, { error: 'Método não permitido' }, 405)

  const authorization = req.headers.get('Authorization')
  if (!authorization) return json(req, { error: 'Não autenticado' }, 401)

  let body: { workspace_id?: string; email?: string; role?: string }
  try {
    body = await req.json()
  } catch {
    return json(req, { error: 'JSON inválido' }, 400)
  }
  const email = String(body.email ?? '').trim().toLowerCase()
  const role = String(body.role ?? '')
  const workspaceId = String(body.workspace_id ?? '')
  if (!/^[0-9a-f-]{36}$/i.test(workspaceId) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !ROLES.has(role)) {
    return json(req, { error: 'Dados do convite inválidos' }, 400)
  }

  // Cliente com o JWT do usuário: todas as verificações de permissão acontecem no banco.
  const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  })

  const { data: rows, error } = await userClient.rpc('create_workspace_invitation', {
    p_workspace_id: workspaceId,
    p_email: email,
    p_role: role,
  })
  if (error) {
    const status = error.code === '42501' ? 403 : error.code === '23505' ? 409 : 400
    return json(req, { error: error.message }, status)
  }
  const invitation = rows?.[0] as { token: string; expires_at: string } | undefined
  if (!invitation) return json(req, { error: 'Falha ao criar convite' }, 500)

  // Envio de e-mail opcional (Resend). Sem configuração, o app exibe o link para copiar.
  let emailSent = false
  const resendKey = Deno.env.get('RESEND_API_KEY')
  const appUrl = Deno.env.get('APP_URL')
  const from = Deno.env.get('INVITE_FROM_EMAIL')
  if (resendKey && appUrl && from) {
    const { data: ws } = await userClient.from('workspaces').select('name').eq('id', workspaceId).single()
    const link = `${appUrl.replace(/\/$/, '')}/convite/${encodeURIComponent(invitation.token)}`
    const name = escapeHtml(ws?.name ?? 'um workspace')
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: [email],
        subject: `Convite para ${ws?.name ?? 'um workspace'} no My Planner`,
        html: `<p>Você foi convidado(a) como <strong>${ROLE_LABEL[role]}</strong> para <strong>${name}</strong> no My Planner.</p>
<p><a href="${escapeHtml(link)}">Aceitar convite</a></p>
<p>O convite expira em 7 dias e só pode ser aceito por ${escapeHtml(email)}.</p>`,
      }),
    })
    emailSent = res.ok
    if (!res.ok) console.error('Resend falhou', res.status, await res.text())
  }

  return json(req, { token: invitation.token, expires_at: invitation.expires_at, email_sent: emailSent })
})
