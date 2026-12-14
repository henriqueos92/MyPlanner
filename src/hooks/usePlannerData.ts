import { useLiveQuery } from 'dexie-react-hooks'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { CategoryRow, EventRow, ReminderRow, TaskRow } from '@/infrastructure/supabase/database.types'

const EMPTY: never[] = []

/** Dados reativos do IndexedDB: a interface atualiza assim que algo muda localmente ou chega do servidor. */
export function useEvents(workspaceId: string | null | undefined): EventRow[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? (await getLocalDb().events.where('workspace_id').equals(workspaceId).toArray()).filter((e) => !e.deleted_at)
          : EMPTY,
      [workspaceId],
    ) ?? EMPTY
  )
}

export function useTasks(workspaceId: string | null | undefined): TaskRow[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? (await getLocalDb().tasks.where('workspace_id').equals(workspaceId).toArray()).filter((t) => !t.deleted_at)
          : EMPTY,
      [workspaceId],
    ) ?? EMPTY
  )
}

export function useReminders(workspaceId: string | null | undefined): ReminderRow[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? (await getLocalDb().reminders.where('workspace_id').equals(workspaceId).toArray()).filter((r) => !r.deleted_at)
          : EMPTY,
      [workspaceId],
    ) ?? EMPTY
  )
}

/** Todos os lembretes do usuário (o agendador de notificações ignora o workspace ativo). */
export function useAllReminders(): ReminderRow[] {
  return (
    useLiveQuery(async () => (hasLocalDb() ? (await getLocalDb().reminders.toArray()).filter((r) => !r.deleted_at) : EMPTY), []) ??
    EMPTY
  )
}

export function useCategories(workspaceId: string | null | undefined): CategoryRow[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? (await getLocalDb().categories.where('workspace_id').equals(workspaceId).toArray())
              .filter((c) => !c.deleted_at)
              .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'pt-BR'))
          : EMPTY,
      [workspaceId],
    ) ?? EMPTY
  )
}

/** Indica se o banco local já carregou (evita "vazio" piscando antes dos dados). */
export function useLocalReady(workspaceId: string | null | undefined): boolean {
  return useLiveQuery(async () => (workspaceId && hasLocalDb() ? true : false), [workspaceId]) ?? false
}
