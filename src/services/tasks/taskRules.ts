import type { TaskRow } from '@/infrastructure/supabase/database.types'
import { dateKey } from '@/modules/calendar/lib/time'
import { PRIORITY_RANK } from './taskService'

export function isOpen(task: TaskRow): boolean {
  return !task.deleted_at && (task.status === 'todo' || task.status === 'in_progress')
}

/** Vencida: aberta e com vencimento antes de agora (sem hora = fim do dia). */
export function isOverdue(task: TaskRow, now = new Date()): boolean {
  if (!isOpen(task) || !task.due_date) return false
  const today = dateKey(now)
  if (task.due_date < today) return true
  if (task.due_date > today || !task.due_time) return false
  const [h, m] = task.due_time.split(':').map(Number)
  return now.getHours() * 60 + now.getMinutes() > h * 60 + m
}

export function isDueToday(task: TaskRow, now = new Date()): boolean {
  return isOpen(task) && task.due_date === dateKey(now)
}

export type TaskSort = 'due' | 'priority' | 'created' | 'title'

export function sortTasks(tasks: TaskRow[], sort: TaskSort): TaskRow[] {
  const byDue = (a: TaskRow, b: TaskRow) =>
    (a.due_date ?? '9999') .localeCompare(b.due_date ?? '9999') || (a.due_time ?? '99').localeCompare(b.due_time ?? '99')
  const cmp: Record<TaskSort, (a: TaskRow, b: TaskRow) => number> = {
    due: (a, b) => byDue(a, b) || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority],
    priority: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || byDue(a, b),
    created: (a, b) => b.created_at.localeCompare(a.created_at),
    title: (a, b) => a.title.localeCompare(b.title, 'pt-BR'),
  }
  return [...tasks].sort(cmp[sort])
}

export interface TaskFilter {
  status: 'open' | 'all' | TaskRow['status']
  priority: 'all' | TaskRow['priority']
  categoryId: 'all' | string
  assignee: 'all' | 'me' | 'unassigned'
  projectId: 'all' | 'none' | string
  due: 'all' | 'overdue' | 'today' | 'week' | 'none'
  search: string
}

export const DEFAULT_TASK_FILTER: TaskFilter = {
  status: 'open',
  priority: 'all',
  categoryId: 'all',
  assignee: 'all',
  projectId: 'all',
  due: 'all',
  search: '',
}

export function filterTasks(tasks: TaskRow[], f: TaskFilter, userId: string, now = new Date()): TaskRow[] {
  const today = dateKey(now)
  const weekEnd = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7))
  const q = f.search.trim().toLocaleLowerCase('pt-BR')
  return tasks.filter((t) => {
    if (t.deleted_at) return false
    if (f.status === 'open' ? !isOpen(t) : f.status !== 'all' && t.status !== f.status) return false
    if (f.priority !== 'all' && t.priority !== f.priority) return false
    if (f.categoryId !== 'all' && t.category_id !== f.categoryId) return false
    if (f.assignee === 'me' && t.assignee_id !== userId) return false
    if (f.assignee === 'unassigned' && t.assignee_id) return false
    if (f.projectId === 'none' && t.project_id) return false
    if (f.projectId !== 'all' && f.projectId !== 'none' && t.project_id !== f.projectId) return false
    if (f.due === 'overdue' && !isOverdue(t, now)) return false
    if (f.due === 'today' && t.due_date !== today) return false
    if (f.due === 'week' && !(t.due_date && t.due_date >= today && t.due_date <= weekEnd)) return false
    if (f.due === 'none' && t.due_date) return false
    if (q && !`${t.title} ${t.description}`.toLocaleLowerCase('pt-BR').includes(q)) return false
    return true
  })
}
