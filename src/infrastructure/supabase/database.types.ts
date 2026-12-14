/**
 * Tipos do banco (espelham supabase/migrations).
 * Regenerar com: npx supabase gen types typescript --linked > src/infrastructure/supabase/database.types.ts
 */
export type WorkspaceType = 'personal' | 'professional' | 'shared'
export type WorkspaceRole = 'owner' | 'admin' | 'editor' | 'viewer'
export type ThemePreference = 'light' | 'dark' | 'system'

type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type ProfileRow = {
  id: string
  email: string
  full_name: string
  avatar_url: string | null
  timezone: string
  locale: string
  created_at: string
  updated_at: string
  version: number
}

export type WorkspaceRow = {
  id: string
  name: string
  description: string
  type: WorkspaceType
  color: string
  icon: string
  owner_id: string
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  version: number
  deleted_at: string | null
}

export type WorkspaceMemberRow = {
  workspace_id: string
  user_id: string
  role: WorkspaceRole
  invited_by: string | null
  created_at: string
  updated_at: string
  version: number
}

export type WorkspaceInvitationRow = {
  id: string
  workspace_id: string
  email: string
  role: WorkspaceRole
  token_hash: string
  invited_by: string | null
  expires_at: string
  accepted_at: string | null
  accepted_by: string | null
  revoked_at: string | null
  created_at: string
}

export type PlannerSettingsRow = {
  user_id: string
  theme: ThemePreference
  accent: string
  active_workspace_id: string | null
  week_starts_on: number
  preferences: Json
  created_at: string
  updated_at: string
  version: number
}

type NoWrite = { [_ in never]: never }

type Table<Row, Insert = Partial<Row>, Update = Partial<Row>> = {
  Row: Row
  Insert: Insert
  Update: Update
  Relationships: []
}

export type Database = {
  __InternalSupabase: { PostgrestVersion: '13' }
  public: {
    Tables: {
      profiles: Table<ProfileRow, NoWrite, Partial<Pick<ProfileRow, 'full_name' | 'avatar_url' | 'timezone' | 'locale'>>>
      workspaces: Table<WorkspaceRow, NoWrite, Partial<Pick<WorkspaceRow, 'name' | 'description' | 'type' | 'color' | 'icon'>>>
      workspace_members: Table<WorkspaceMemberRow, NoWrite, Pick<WorkspaceMemberRow, 'role'>>
      workspace_invitations: Table<WorkspaceInvitationRow, NoWrite, NoWrite>
      planner_settings: Table<
        PlannerSettingsRow,
        Partial<PlannerSettingsRow> & { user_id: string },
        Partial<Pick<PlannerSettingsRow, 'theme' | 'accent' | 'active_workspace_id' | 'week_starts_on' | 'preferences'>>
      >
    }
    Views: { [_ in never]: never }
    Functions: {
      create_workspace: {
        Args: { p_name: string; p_type?: WorkspaceType; p_color?: string; p_icon?: string; p_description?: string }
        Returns: WorkspaceRow
      }
      delete_workspace: { Args: { p_workspace_id: string }; Returns: undefined }
      transfer_workspace_ownership: { Args: { p_workspace_id: string; p_new_owner_id: string }; Returns: undefined }
      create_workspace_invitation: {
        Args: { p_workspace_id: string; p_email: string; p_role: WorkspaceRole }
        Returns: { invitation_id: string; token: string; expires_at: string }[]
      }
      get_invitation_preview: {
        Args: { p_token: string }
        Returns: {
          workspace_name: string
          role: WorkspaceRole
          email: string
          expires_at: string
          status: 'pending' | 'accepted' | 'revoked' | 'expired'
        }[]
      }
      accept_workspace_invitation: { Args: { p_token: string }; Returns: string }
      revoke_workspace_invitation: { Args: { p_invitation_id: string }; Returns: undefined }
    }
    Enums: { workspace_type: WorkspaceType; workspace_role: WorkspaceRole }
    CompositeTypes: { [_ in never]: never }
  }
}
