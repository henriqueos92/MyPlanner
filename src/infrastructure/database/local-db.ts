import Dexie, { type EntityTable } from 'dexie'
import type {
  CategoryRow,
  ConnectedAccountRow,
  EventRow,
  ExternalCalendarRow,
  GoalRow,
  HabitLogRow,
  HabitRow,
  ProjectRow,
  ExternalEventRow,
  NotebookItemRow,
  NotebookPageRow,
  NotebookRow,
  NotebookStrokeRow,
  PlannerSettingsRow,
  ReminderRow,
  TaskRow,
  ProfileRow,
  WorkspaceMemberRow,
  WorkspaceRow,
} from '@/infrastructure/supabase/database.types'
import type { OutboxOperation } from '@/infrastructure/sync/types'

/** Arquivo de imagem guardado no dispositivo (enviado ao Storage pela outbox; também cache). */
export interface MediaEntry {
  id: string // = notebook_items.id
  path: string
  mime: string
  /** Bytes da imagem. ArrayBuffer (e não Blob): o Safari pode recusar Blob no IndexedDB. */
  data: ArrayBuffer
  uploaded: boolean
  cachedAt: string
}

export interface MetaEntry {
  key: string
  value: unknown
}

/**
 * Banco local (IndexedDB) de UM usuário.
 * Cada usuário tem um banco próprio (`my-planner-<userId>`): dados de uma conta
 * nunca são lidos por outra, mesmo no mesmo dispositivo.
 */
export class PlannerLocalDb extends Dexie {
  workspaces!: EntityTable<WorkspaceRow, 'id'>
  members!: EntityTable<WorkspaceMemberRow & { key: string }, 'key'>
  profiles!: EntityTable<ProfileRow, 'id'>
  settings!: EntityTable<PlannerSettingsRow, 'user_id'>
  outbox!: EntityTable<OutboxOperation, 'operationId'>
  meta!: EntityTable<MetaEntry, 'key'>
  categories!: EntityTable<CategoryRow, 'id'>
  events!: EntityTable<EventRow, 'id'>
  tasks!: EntityTable<TaskRow, 'id'>
  reminders!: EntityTable<ReminderRow, 'id'>
  accounts!: EntityTable<ConnectedAccountRow, 'id'>
  externalCalendars!: EntityTable<ExternalCalendarRow, 'id'>
  externalEvents!: EntityTable<ExternalEventRow, 'id'>
  notebooks!: EntityTable<NotebookRow, 'id'>
  pages!: EntityTable<NotebookPageRow, 'id'>
  strokes!: EntityTable<NotebookStrokeRow, 'id'>
  items!: EntityTable<NotebookItemRow, 'id'>
  media!: EntityTable<MediaEntry, 'id'>
  projects!: EntityTable<ProjectRow, 'id'>
  goals!: EntityTable<GoalRow, 'id'>
  habits!: EntityTable<HabitRow, 'id'>
  habitLogs!: EntityTable<HabitLogRow, 'id'>

  readonly userId: string

  constructor(userId: string) {
    super(localDbName(userId))
    this.userId = userId
    this.version(1).stores({
      workspaces: 'id, type, updated_at',
      members: 'key, workspace_id, user_id',
      profiles: 'id',
      settings: 'user_id',
      outbox: 'operationId, status, createdAt, entityType, entityId, [status+createdAt]',
      meta: 'key',
    })
    // v2 — Etapa 3: conteúdo sincronizado (inclui tombstones com deleted_at).
    this.version(2).stores({
      categories: 'id, workspace_id, updated_at',
      events: 'id, workspace_id, starts_at, recurrence_parent_id, updated_at',
      tasks: 'id, workspace_id, due_date, status, event_id, updated_at',
      reminders: 'id, workspace_id, remind_at, event_id, task_id, updated_at',
    })
    // v3 — Etapa 4: contas Outlook, calendários e eventos externos (cache para uso offline).
    this.version(3).stores({
      accounts: 'id',
      externalCalendars: 'id, connected_account_id',
      externalEvents: 'id, external_calendar_id, connected_account_id, starts_at, updated_at',
    })
    // v4 — Etapa 5: cadernos, páginas, traços, imagens e arquivos locais.
    this.version(4).stores({
      notebooks: 'id, workspace_id, updated_at',
      pages: 'id, workspace_id, notebook_id, updated_at',
      strokes: 'id, workspace_id, page_id, updated_at',
      items: 'id, workspace_id, page_id, updated_at',
      media: 'id, uploaded',
    })
    // v5 — Fase 7: projetos, metas, hábitos e registros; tarefas indexadas por projeto.
    this.version(5).stores({
      projects: 'id, workspace_id, updated_at',
      goals: 'id, workspace_id, project_id, updated_at',
      habits: 'id, workspace_id, updated_at',
      habitLogs: 'id, workspace_id, habit_id, log_date, updated_at',
      tasks: 'id, workspace_id, due_date, status, event_id, project_id, updated_at',
    })
  }
}

export function localDbName(userId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error('userId inválido para banco local')
  return `my-planner-${userId}`
}

let current: PlannerLocalDb | null = null

/** Abre (ou reutiliza) o banco do usuário autenticado, fechando o de outro usuário. */
export function openLocalDb(userId: string): PlannerLocalDb {
  if (current && current.userId === userId) return current
  current?.close()
  current = new PlannerLocalDb(userId)
  // Outra aba abriu uma versão mais nova do banco (app atualizado): fecha e pede recarga.
  current.on('versionchange', () => {
    current?.close()
    window.dispatchEvent(new CustomEvent('my-planner:db-outdated'))
    return false
  })
  return current
}

export function getLocalDb(): PlannerLocalDb {
  if (!current) throw new Error('Banco local não inicializado: nenhum usuário autenticado')
  return current
}

export function hasLocalDb(): boolean {
  return current !== null
}

export function closeLocalDb(): void {
  current?.close()
  current = null
}

/** Remove definitivamente os dados locais do usuário neste dispositivo. */
export async function deleteLocalDb(userId: string): Promise<void> {
  if (current?.userId === userId) closeLocalDb()
  await Dexie.delete(localDbName(userId))
}

/** Pede ao navegador armazenamento persistente (evita limpeza automática). */
export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  try {
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return false
  }
}
