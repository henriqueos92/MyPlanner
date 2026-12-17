import { getLocalDb } from '@/infrastructure/database/local-db'
import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { GoalRow, HabitRow, ProjectRow } from '@/infrastructure/supabase/database.types'
import { dateKey } from '@/modules/calendar/lib/time'

type ProjectInput = Pick<ProjectRow, 'name' | 'description' | 'status' | 'color' | 'start_date' | 'due_date' | 'owner_id'>
type GoalInput = Pick<GoalRow, 'title' | 'description' | 'project_id' | 'target_date' | 'unit' | 'start_value' | 'current_value' | 'target_value'>
type HabitInput = Pick<HabitRow, 'name' | 'color' | 'frequency' | 'weekdays' | 'times_per_week' | 'goal_id'>

export const projectService = {
  create: (workspaceId: string, v: ProjectInput) => syncedRepository.create('project', workspaceId, { ...v, name: v.name.trim(), sort_order: Date.now() } as never),
  update: (id: string, v: Partial<ProjectInput>) => syncedRepository.update('project', id, v as never),
  remove: (id: string) => syncedRepository.remove('project', id),
}

export const goalService = {
  create: (workspaceId: string, v: GoalInput) => syncedRepository.create('goal', workspaceId, { ...v, title: v.title.trim(), sort_order: Date.now() } as never),
  update: (id: string, v: Partial<GoalInput>) => syncedRepository.update('goal', id, v as never),
  setProgress: (goal: GoalRow, value: number) => syncedRepository.update('goal', goal.id, { current_value: value } as never),
  remove: (id: string) => syncedRepository.remove('goal', id),
}

export const habitService = {
  create: (workspaceId: string, v: HabitInput) => syncedRepository.create('habit', workspaceId, { ...v, name: v.name.trim(), sort_order: Date.now() } as never),
  update: (id: string, v: Partial<HabitInput>) => syncedRepository.update('habit', id, v as never),
  archive: (habit: HabitRow, archived: boolean) =>
    syncedRepository.update('habit', habit.id, { archived_at: archived ? new Date().toISOString() : null } as never),
  remove: (id: string) => syncedRepository.remove('habit', id),

  /** Marca/desmarca o dia. Desmarcar vira tombstone; marcar de novo restaura o mesmo registro. */
  async toggle(habit: HabitRow, day: Date): Promise<boolean> {
    const key = dateKey(day)
    const logs = await getLocalDb().habitLogs.where('habit_id').equals(habit.id).toArray()
    const sameDay = logs.filter((l) => l.log_date === key)
    const active = sameDay.find((l) => !l.deleted_at)
    if (active) {
      await syncedRepository.remove('habit_log', active.id)
      return false
    }
    const tombstone = sameDay.find((l) => l.deleted_at)
    if (tombstone) await syncedRepository.restore('habit_log', tombstone.id)
    else await syncedRepository.create('habit_log', habit.workspace_id, { habit_id: habit.id, log_date: key } as never)
    return true
  },
}
