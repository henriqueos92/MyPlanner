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

export type TaskStatus = 'todo' | 'in_progress' | 'done' | 'cancelled'
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent'
export type CategoryKind = 'any' | 'event' | 'task'

type Audit = {
  created_by: string | null
  updated_by: string | null
  created_at: string
  updated_at: string
  version: number
  deleted_at: string | null
}

export type CategoryRow = Audit & {
  id: string
  workspace_id: string
  name: string
  color: string
  kind: CategoryKind
  sort_order: number
}

export type EventRow = Audit & {
  id: string
  workspace_id: string
  title: string
  description: string
  location: string
  starts_at: string
  ends_at: string
  all_day: boolean
  timezone: string
  recurrence_rule: string | null
  recurrence_exdates: string[]
  recurrence_parent_id: string | null
  original_start: string | null
  category_id: string | null
  color: string | null
  reminder_minutes: number[]
  attendees: { name?: string; email: string }[]
}

export type TaskRow = Audit & {
  id: string
  workspace_id: string
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  start_date: string | null
  due_date: string | null
  due_time: string | null
  category_id: string | null
  assignee_id: string | null
  event_id: string | null
  project_id: string | null
  completed_at: string | null
  sort_order: number
}

export type ReminderRow = Audit & {
  id: string
  workspace_id: string
  title: string
  notes: string
  remind_at: string
  recurrence_rule: string | null
  event_id: string | null
  task_id: string | null
  completed_at: string | null
}

export type ProjectStatus = 'planned' | 'active' | 'paused' | 'completed' | 'cancelled'

export type ProjectRow = Audit & {
  id: string
  workspace_id: string
  name: string
  description: string
  status: ProjectStatus
  color: string
  start_date: string | null
  due_date: string | null
  owner_id: string | null
  sort_order: number
}

export type GoalRow = Audit & {
  id: string
  workspace_id: string
  title: string
  description: string
  project_id: string | null
  target_date: string | null
  unit: string
  start_value: number
  current_value: number
  target_value: number
  completed_at: string | null
  sort_order: number
}

export type HabitRow = Audit & {
  id: string
  workspace_id: string
  name: string
  color: string
  frequency: 'daily' | 'weekly'
  weekdays: number[]
  times_per_week: number
  goal_id: string | null
  archived_at: string | null
  sort_order: number
}

export type HabitLogRow = Audit & {
  id: string
  workspace_id: string
  habit_id: string
  log_date: string
}

export type PageBackgroundKind = 'blank' | 'lined' | 'grid' | 'dotted'

export type NotebookRow = Audit & {
  id: string
  workspace_id: string
  title: string
  description: string
  color: string
  category_id: string | null
  sort_order: number
  /** 'journal' = Diário (páginas do dia). Registros antigos podem não ter o campo. */
  kind: NotebookKind
}

export type NotebookKind = 'notebook' | 'journal'

export type NotebookPageRow = Audit & {
  id: string
  workspace_id: string
  notebook_id: string
  title: string
  body: string
  background: PageBackgroundKind
  width: number
  height: number
  sort_order: number
  /** Data da página do dia (só no Diário). */
  page_date: string | null
  /** Fonte do texto digitado na folha (alinhado às pautas). */
  text_font: 'hand' | 'script' | 'sans' | 'serif'
}

export type NotebookStrokeRow = Audit & {
  id: string
  workspace_id: string
  page_id: string
  tool: 'pen' | 'highlighter' | 'eraser'
  color: string
  width: number
  points: [number, number, number, number][]
  sort_order: number
}

export type NotebookItemRow = Audit & {
  id: string
  workspace_id: string
  page_id: string
  kind: 'image'
  storage_path: string
  mime_type: string
  x: number
  y: number
  w: number
  h: number
  /** Giro em graus (0, 90, 180, 270). */
  rotation: number
  /** Recorte na imagem original, em frações (0–1). */
  crop_x: number
  crop_y: number
  crop_w: number
  crop_h: number
  sort_order: number
}

export type AccountKind = 'personal' | 'work'

export type ConnectedAccountRow = {
  id: string
  user_id: string
  provider: 'microsoft' | 'ics'
  provider_account_id: string
  tenant_id: string | null
  email: string
  display_name: string
  label: string
  account_kind: AccountKind
  color: string
  scopes: string[]
  can_write: boolean
  status: 'active' | 'needs_reauth' | 'error'
  last_error: string | null
  last_synced_at: string | null
  created_at: string
  updated_at: string
  version: number
}

export type ExternalCalendarRow = {
  id: string
  user_id: string
  connected_account_id: string
  external_calendar_id: string
  name: string
  color: string
  provider_color: string | null
  owner_email: string
  is_default: boolean
  can_edit: boolean
  is_selected: boolean
  sync_status: 'idle' | 'syncing' | 'ok' | 'error'
  sync_error: string | null
  last_synced_at: string | null
  created_at: string
  updated_at: string
  version: number
}

export type ExternalEventRow = {
  id: string
  user_id: string
  connected_account_id: string
  external_calendar_id: string
  provider: 'microsoft'
  external_event_id: string
  series_master_id: string | null
  ical_uid: string | null
  event_type: string
  title: string
  location: string
  description: string
  starts_at: string
  ends_at: string
  all_day: boolean
  timezone: string
  is_cancelled: boolean
  show_as: string | null
  organizer: { name: string; email: string } | null
  attendees: { name: string; email: string; response: string; type: string }[]
  web_link: string | null
  online_meeting_url: string | null
  change_key: string | null
  original_updated_at: string | null
  sync_status: 'synced' | 'pending' | 'error'
  created_at: string
  updated_at: string
  version: number
  deleted_at: string | null
}

export type SourceMode = 'all' | 'personal' | 'work' | 'planner' | 'custom'

export type CalendarPreferencesRow = {
  user_id: string
  source_mode: SourceMode
  hidden_source_ids: string[]
  default_destination: string | null
  created_at: string
  updated_at: string
  version: number
}

export type ApplyOperationResult =
  | { status: 'applied'; version: number; record: Record<string, unknown> }
  | { status: 'conflict'; remote?: Record<string, unknown>; message?: string }
  | { status: 'rejected'; message: string; code?: string }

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
      planner_categories: Table<CategoryRow, NoWrite, NoWrite>
      planner_events: Table<EventRow, NoWrite, NoWrite>
      planner_tasks: Table<TaskRow, NoWrite, NoWrite>
      reminders: Table<ReminderRow, NoWrite, NoWrite>
      planner_projects: Table<ProjectRow, NoWrite, NoWrite>
      planner_goals: Table<GoalRow, NoWrite, NoWrite>
      planner_habits: Table<HabitRow, NoWrite, NoWrite>
      habit_logs: Table<HabitLogRow, NoWrite, NoWrite>
      notebooks: Table<NotebookRow, NoWrite, NoWrite>
      notebook_pages: Table<NotebookPageRow, NoWrite, NoWrite>
      notebook_strokes: Table<NotebookStrokeRow, NoWrite, NoWrite>
      notebook_items: Table<NotebookItemRow, NoWrite, NoWrite>
      connected_accounts: Table<ConnectedAccountRow, NoWrite, Partial<Pick<ConnectedAccountRow, 'label' | 'account_kind' | 'color'>>>
      external_calendars: Table<ExternalCalendarRow, NoWrite, Partial<Pick<ExternalCalendarRow, 'color' | 'is_selected'>>>
      external_events: Table<ExternalEventRow, NoWrite, NoWrite>
      calendar_preferences: Table<
        CalendarPreferencesRow,
        Partial<CalendarPreferencesRow> & { user_id: string },
        Partial<Pick<CalendarPreferencesRow, 'source_mode' | 'hidden_source_ids' | 'default_destination'>>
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
      apply_operations: {
        Args: { p_operations: Record<string, unknown>[] }
        Returns: ApplyOperationResult[]
      }
      apply_operation: {
        Args: {
          p_operation_id: string
          p_entity_type: string
          p_operation_type: string
          p_entity_id: string
          p_workspace_id: string
          p_base_version: number | null
          p_payload: Record<string, unknown>
        }
        Returns: ApplyOperationResult
      }
    }
    Enums: {
      workspace_type: WorkspaceType
      workspace_role: WorkspaceRole
      task_status: TaskStatus
      task_priority: TaskPriority
      category_kind: CategoryKind
    }
    CompositeTypes: { [_ in never]: never }
  }
}
