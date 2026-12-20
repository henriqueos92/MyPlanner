import { readFunctionError } from '@/infrastructure/supabase/functionErrors'
import { appUrl } from '@/lib/env'
import { getSupabase } from '@/infrastructure/supabase/client'
import type { WorkspaceRole, WorkspaceType } from '@/infrastructure/supabase/database.types'
import { AppError, toAppError, unwrap, unwrapMaybe } from '@/infrastructure/supabase/errors'
import type { PendingInvitation, WorkspaceMember, WorkspaceWithRole } from '@/types/workspace'
import { mergeWithRole, workspaceRepository } from './workspaceRepository'

export interface WorkspaceInput {
  name: string
  type: Exclude<WorkspaceType, 'personal'>
  color: string
  icon: string
  description: string
}

export interface InviteResult {
  link: string
  emailSent: boolean
  expiresAt: string
}

export function invitationLink(token: string): string {
  return `${appUrl()}/convite/${encodeURIComponent(token)}`
}

export const workspaceService = {
  /** Busca no servidor e atualiza o cache local; offline, usa o cache. */
  async list(userId: string): Promise<{ workspaces: WorkspaceWithRole[]; fromCache: boolean }> {
    const sb = getSupabase()
    try {
      const [workspaces, memberships] = await Promise.all([
        sb.from('workspaces').select('*').is('deleted_at', null).then(unwrap),
        sb.from('workspace_members').select('*').eq('user_id', userId).then(unwrap),
      ])
      await workspaceRepository.replaceAll(userId, workspaces, memberships)
      return { workspaces: mergeWithRole(workspaces, memberships), fromCache: false }
    } catch (error) {
      const cached = await workspaceRepository.listWithRole(userId)
      if (cached.length > 0) return { workspaces: cached, fromCache: true }
      throw toAppError(error)
    }
  },

  async create(input: WorkspaceInput): Promise<string> {
    const row = unwrap(
      await getSupabase().rpc('create_workspace', {
        p_name: input.name,
        p_type: input.type,
        p_color: input.color,
        p_icon: input.icon,
        p_description: input.description,
      }),
    )
    return row.id
  },

  async update(id: string, input: Partial<WorkspaceInput>): Promise<void> {
    const result = await getSupabase().from('workspaces').update(input).eq('id', id).select('id')
    const rows = unwrap(result)
    if (rows.length === 0) throw new AppError('Você não tem permissão para editar este workspace.', '42501')
  },

  async remove(id: string): Promise<void> {
    unwrapMaybe(await getSupabase().rpc('delete_workspace', { p_workspace_id: id }))
  },

  async leave(workspaceId: string, userId: string): Promise<void> {
    const rows = unwrap(
      await getSupabase()
        .from('workspace_members')
        .delete()
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
        .select('user_id'),
    )
    if (rows.length === 0) throw new AppError('Não foi possível sair do workspace.')
  },

  async listMembers(workspaceId: string): Promise<WorkspaceMember[]> {
    const sb = getSupabase()
    const members = unwrap(await sb.from('workspace_members').select('*').eq('workspace_id', workspaceId))
    const ids = members.map((m) => m.user_id)
    const profiles = ids.length ? unwrap(await sb.from('profiles').select('*').in('id', ids)) : []
    const byId = new Map(profiles.map((p) => [p.id, p]))
    const order: Record<WorkspaceRole, number> = { owner: 0, admin: 1, editor: 2, viewer: 3 }
    return members
      .map((m) => {
        const p = byId.get(m.user_id)
        return {
          userId: m.user_id,
          role: m.role,
          fullName: p?.full_name || p?.email || 'Membro',
          email: p?.email ?? '',
          avatarUrl: p?.avatar_url ?? null,
          joinedAt: m.created_at,
        }
      })
      .sort((a, b) => order[a.role] - order[b.role] || a.fullName.localeCompare(b.fullName, 'pt-BR'))
  },

  async updateMemberRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
    const rows = unwrap(
      await getSupabase()
        .from('workspace_members')
        .update({ role })
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
        .select('user_id'),
    )
    if (rows.length === 0) throw new AppError('Você não tem permissão para alterar este membro.', '42501')
  },

  async removeMember(workspaceId: string, userId: string): Promise<void> {
    const rows = unwrap(
      await getSupabase()
        .from('workspace_members')
        .delete()
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
        .select('user_id'),
    )
    if (rows.length === 0) throw new AppError('Você não tem permissão para remover este membro.', '42501')
  },

  async transferOwnership(workspaceId: string, newOwnerId: string): Promise<void> {
    unwrapMaybe(
      await getSupabase().rpc('transfer_workspace_ownership', {
        p_workspace_id: workspaceId,
        p_new_owner_id: newOwnerId,
      }),
    )
  },

  async listInvitations(workspaceId: string): Promise<PendingInvitation[]> {
    const rows = unwrap(
      await getSupabase()
        .from('workspace_invitations')
        .select('*')
        .eq('workspace_id', workspaceId)
        .is('accepted_at', null)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
    )
    return rows.map((r) => ({ id: r.id, email: r.email, role: r.role, expiresAt: r.expires_at, createdAt: r.created_at }))
  },

  /**
   * Convida via Edge Function `invite-member` (cria o convite com as permissões do
   * usuário e envia e-mail quando possível). Se a função não estiver publicada,
   * cria o convite pela RPC — a autorização é a mesma, só não há e-mail.
   */
  async invite(workspaceId: string, email: string, role: WorkspaceRole): Promise<InviteResult> {
    const sb = getSupabase()
    const { data, error } = await sb.functions.invoke<{ token: string; expires_at: string; email_sent: boolean; error?: string }>(
      'invite-member',
      { body: { workspace_id: workspaceId, email, role, app_url: appUrl() } },
    )
    if (!error && data?.token) {
      return { link: invitationLink(data.token), emailSent: data.email_sent, expiresAt: data.expires_at }
    }
    // Função indisponível (não publicada/sem resposta): cai para o convite por link via RPC.
    const failure = error ? await readFunctionError(error) : null
    if (failure?.status && failure.status !== 404) throw new AppError(failure.message ?? 'Não foi possível criar o convite.')
    const rows = unwrap(
      await sb.rpc('create_workspace_invitation', { p_workspace_id: workspaceId, p_email: email, p_role: role }),
    )
    const row = rows[0]
    return { link: invitationLink(row.token), emailSent: false, expiresAt: row.expires_at }
  },

  async revokeInvitation(invitationId: string): Promise<void> {
    unwrapMaybe(await getSupabase().rpc('revoke_workspace_invitation', { p_invitation_id: invitationId }))
  },

  async previewInvitation(token: string) {
    const rows = unwrap(await getSupabase().rpc('get_invitation_preview', { p_token: token }))
    return rows[0] ?? null
  },

  async acceptInvitation(token: string): Promise<string> {
    return unwrap(await getSupabase().rpc('accept_workspace_invitation', { p_token: token }))
  },
}
