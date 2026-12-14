import type { WorkspaceRole, WorkspaceRow } from '@/infrastructure/supabase/database.types'

export type { WorkspaceRole, WorkspaceType } from '@/infrastructure/supabase/database.types'

export interface WorkspaceWithRole extends WorkspaceRow {
  role: WorkspaceRole
}

export interface WorkspaceMember {
  userId: string
  role: WorkspaceRole
  fullName: string
  email: string
  avatarUrl: string | null
  joinedAt: string
}

export interface PendingInvitation {
  id: string
  email: string
  role: WorkspaceRole
  expiresAt: string
  createdAt: string
}

export const ROLE_RANK: Record<WorkspaceRole, number> = { owner: 4, admin: 3, editor: 2, viewer: 1 }

export const ROLE_LABEL: Record<WorkspaceRole, string> = {
  owner: 'Proprietário',
  admin: 'Administrador',
  editor: 'Editor',
  viewer: 'Leitor',
}

export const ROLE_DESCRIPTION: Record<WorkspaceRole, string> = {
  owner: 'Controle total do workspace.',
  admin: 'Gerencia membros e conteúdo.',
  editor: 'Cria e edita conteúdo.',
  viewer: 'Somente leitura.',
}
