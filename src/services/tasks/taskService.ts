import { syncedRepository } from '@/infrastructure/database/repositories/syncedRepository'
import type { TaskPriority, TaskRow, TaskStatus } from '@/infrastructure/supabase/database.types'

export interface TaskInput {
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  startDate: string | null
  dueDate: string | null
  dueTime: string | null
  categoryId: string | null
  assigneeId: string | null
  eventId: string | null
  projectId?: string | null
}

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'A fazer',
  in_progress: 'Em andamento',
  done: 'Concluída',
  cancelled: 'Cancelada',
}

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Baixa',
  medium: 'Média',
  high: 'Alta',
  urgent: 'Urgente',
}

export const PRIORITY_RANK: Record<TaskPriority, number> = { urgent: 0, high: 1, medium: 2, low: 3 }

function toRow(input: TaskInput): Partial<TaskRow> {
  if (input.startDate && input.dueDate && input.startDate > input.dueDate) {
    throw new Error('A data de início deve ser anterior ao vencimento.')
  }
  return {
    title: input.title.trim(),
    description: input.description,
    status: input.status,
    priority: input.priority,
    start_date: input.startDate || null,
    due_date: input.dueDate || null,
    due_time: input.dueDate && input.dueTime ? input.dueTime : null,
    category_id: input.categoryId,
    assignee_id: input.assigneeId,
    event_id: input.eventId,
    ...(input.projectId !== undefined ? { project_id: input.projectId } : {}),
  }
}

export const taskService = {
  create(workspaceId: string, input: TaskInput) {
    return syncedRepository.create('task', workspaceId, toRow(input) as never)
  },
  update(id: string, input: TaskInput) {
    return syncedRepository.update('task', id, toRow(input) as never)
  },
  setStatus(task: TaskRow, status: TaskStatus) {
    return syncedRepository.update('task', task.id, {
      status,
      completed_at: status === 'done' ? new Date().toISOString() : null,
    } as never)
  },
  toggleDone(task: TaskRow) {
    return this.setStatus(task, task.status === 'done' ? 'todo' : 'done')
  },
  remove(id: string) {
    return syncedRepository.remove('task', id)
  },
}
