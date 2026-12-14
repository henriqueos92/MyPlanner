import { ROLE_RANK, type WorkspaceRole } from '@/types/workspace'

/** Espelha as regras do backend (RLS/triggers) para habilitar a interface. A autoridade é o banco. */
export const permissions = {
  canEditContent: (role: WorkspaceRole) => ROLE_RANK[role] >= ROLE_RANK.editor,
  canManageWorkspace: (role: WorkspaceRole) => ROLE_RANK[role] >= ROLE_RANK.admin,
  canInvite: (role: WorkspaceRole) => ROLE_RANK[role] >= ROLE_RANK.admin,
  canDeleteWorkspace: (role: WorkspaceRole) => role === 'owner',

  /** Papéis que `actor` pode atribuir a outros. */
  assignableRoles(actor: WorkspaceRole): WorkspaceRole[] {
    return (['admin', 'editor', 'viewer'] as const).filter((r) => ROLE_RANK[r] <= ROLE_RANK[actor])
  },

  /** `actor` pode alterar/remover o membro `target` (que não é ele mesmo)? */
  canManageMember(actor: WorkspaceRole, target: WorkspaceRole, isSelf: boolean): boolean {
    if (isSelf || target === 'owner') return false
    return ROLE_RANK[actor] >= ROLE_RANK.admin && ROLE_RANK[target] <= ROLE_RANK[actor]
  },
}
