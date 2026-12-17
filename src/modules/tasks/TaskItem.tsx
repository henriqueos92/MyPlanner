import { CalendarClock, CloudUpload, FolderKanban, User } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import type { CategoryRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { isOverdue } from '@/services/tasks/taskRules'
import { PRIORITY_LABEL, STATUS_LABEL } from '@/services/tasks/taskService'
import { cn } from '@/lib/utils'

const PRIORITY_TONE = { urgent: 'danger', high: 'warning', medium: 'neutral', low: 'neutral' } as const

function dueText(task: TaskRow): string {
  if (!task.due_date) return ''
  const [y, m, d] = task.due_date.split('-').map(Number)
  const date = new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })
  return task.due_time ? `${date}, ${task.due_time.slice(0, 5)}` : date
}

interface Props {
  task: TaskRow
  category?: CategoryRow
  assigneeName?: string
  projectName?: string
  pending: boolean
  canEdit: boolean
  onToggle: (task: TaskRow) => void
  onOpen: (task: TaskRow) => void
}

export function TaskItem({ task, category, assigneeName, projectName, pending, canEdit, onToggle, onOpen }: Props) {
  const done = task.status === 'done'
  const overdue = isOverdue(task)
  return (
    <li className="flex items-start gap-1 border-b border-border py-1 pr-2 last:border-0">
      <Checkbox
        checked={done}
        disabled={!canEdit || task.status === 'cancelled'}
        onChange={() => onToggle(task)}
        aria-label={done ? `Reabrir ${task.title}` : `Concluir ${task.title}`}
      />
      <button type="button" onClick={() => onOpen(task)} className="flex min-w-0 flex-1 flex-col gap-1 py-2.5 text-left">
        <span className={cn('text-sm font-medium', (done || task.status === 'cancelled') && 'text-fg-muted line-through')}>
          {task.title}
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
          {task.status === 'in_progress' && <Badge tone="primary">{STATUS_LABEL.in_progress}</Badge>}
          {task.status === 'cancelled' && <Badge>{STATUS_LABEL.cancelled}</Badge>}
          {(task.priority === 'urgent' || task.priority === 'high') && (
            <Badge tone={PRIORITY_TONE[task.priority]}>{PRIORITY_LABEL[task.priority]}</Badge>
          )}
          {task.due_date && (
            <span className={cn('inline-flex items-center gap-1', overdue && 'font-medium text-danger-strong')}>
              <CalendarClock className="size-3.5" aria-hidden />
              {overdue ? `Atrasada · ${dueText(task)}` : dueText(task)}
            </span>
          )}
          {category && (
            <span className="inline-flex items-center gap-1">
              <span className="size-2 rounded-full" style={{ backgroundColor: category.color }} aria-hidden />
              {category.name}
            </span>
          )}
          {projectName && (
            <span className="inline-flex items-center gap-1">
              <FolderKanban className="size-3.5" aria-hidden /> {projectName}
            </span>
          )}
          {assigneeName && (
            <span className="inline-flex items-center gap-1">
              <User className="size-3.5" aria-hidden /> {assigneeName}
            </span>
          )}
          {pending && <CloudUpload className="size-3.5" aria-label="Aguardando sincronização" />}
        </span>
      </button>
    </li>
  )
}
