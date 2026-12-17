import { useLiveQuery } from 'dexie-react-hooks'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { GoalRow, HabitLogRow, HabitRow, ProjectRow } from '@/infrastructure/supabase/database.types'

const EMPTY: never[] = []

function useWs<T extends { deleted_at: string | null }>(table: 'projects' | 'goals' | 'habits' | 'habitLogs', workspaceId: string | null | undefined): T[] {
  return (
    useLiveQuery(
      async () =>
        workspaceId && hasLocalDb()
          ? ((await getLocalDb().table(table).where('workspace_id').equals(workspaceId).toArray()) as T[]).filter((r) => !r.deleted_at)
          : EMPTY,
      [table, workspaceId],
    ) ?? EMPTY
  )
}

export const useProjects = (ws: string | null | undefined) => useWs<ProjectRow>('projects', ws)
export const useGoals = (ws: string | null | undefined) => useWs<GoalRow>('goals', ws)
export const useHabits = (ws: string | null | undefined) => useWs<HabitRow>('habits', ws)
export const useHabitLogs = (ws: string | null | undefined) => useWs<HabitLogRow>('habitLogs', ws)
