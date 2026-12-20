import { zodResolver } from '@hookform/resolvers/zod'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input, Textarea } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import type { CategoryRow, EventRow, ProjectRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { PRIORITY_LABEL, STATUS_LABEL, type TaskInput } from '@/services/tasks/taskService'
import type { WorkspaceMember } from '@/types/workspace'
import { errorMessage } from '@/lib/utils'

const schema = z
  .object({
    title: z.string().trim().min(1, 'Informe um título').max(200),
    description: z.string().max(10000),
    status: z.enum(['todo', 'in_progress', 'done', 'cancelled']),
    priority: z.enum(['low', 'medium', 'high', 'urgent']),
    startDate: z.string(),
    dueDate: z.string(),
    dueTime: z.string(),
    categoryId: z.string(),
    assigneeId: z.string(),
    eventId: z.string(),
    projectId: z.string(),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.startDate <= v.dueDate, {
    path: ['dueDate'],
    message: 'O vencimento deve ser depois do início',
  })
  .refine((v) => !v.dueTime || !!v.dueDate, { path: ['dueTime'], message: 'Informe a data de vencimento' })

type Values = z.infer<typeof schema>

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: TaskRow | null
  defaults?: Partial<Values>
  categories: CategoryRow[]
  members: WorkspaceMember[]
  events: EventRow[]
  projects?: ProjectRow[]
  onSubmit: (input: TaskInput) => Promise<void>
  onDelete?: () => void
}

export function TaskFormDialog({ open, onOpenChange, task, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={task ? 'Editar tarefa' : 'Nova tarefa'} className="sm:max-w-xl">
        <TaskForm task={task} onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function TaskForm({
  task,
  defaults,
  categories,
  members,
  events,
  projects = [],
  onSubmit,
  onDelete,
  onClose,
}: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: task?.title ?? '',
      description: task?.description ?? '',
      status: task?.status ?? 'todo',
      priority: task?.priority ?? 'medium',
      startDate: task?.start_date ?? '',
      dueDate: task?.due_date ?? '',
      dueTime: task?.due_time?.slice(0, 5) ?? '',
      categoryId: task?.category_id ?? '',
      assigneeId: task?.assignee_id ?? '',
      eventId: task?.event_id ?? '',
      projectId: task?.project_id ?? '',
      ...defaults,
    },
  })
  const { errors, isSubmitting } = form.formState
  const taskCategories = categories.filter((c) => c.kind !== 'event')
  const [cutoff] = useState(() => new Date(Date.now() - 30 * 86_400_000))
  const upcomingEvents = events
    .filter((e) => !e.deleted_at && (e.id === task?.event_id || new Date(e.ends_at) > cutoff))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 100)

  async function submit(v: Values) {
    try {
      await onSubmit({
        title: v.title,
        description: v.description,
        status: v.status,
        priority: v.priority,
        startDate: v.startDate || null,
        dueDate: v.dueDate || null,
        dueTime: v.dueTime || null,
        categoryId: v.categoryId || null,
        assigneeId: v.assigneeId || null,
        eventId: v.eventId || null,
        projectId: v.projectId || null,
      })
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
      <FormField label="Título" error={errors.title?.message}>
        <Input autoFocus placeholder="Ex.: Entregar relatório" {...form.register('title')} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Status">
          <NativeSelect {...form.register('status')}>
            {Object.entries(STATUS_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Prioridade">
          <NativeSelect {...form.register('priority')}>
            {Object.entries(PRIORITY_LABEL).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Início" error={errors.startDate?.message}>
          <Input type="date" {...form.register('startDate')} />
        </FormField>
        <FormField label="Vencimento" error={errors.dueDate?.message}>
          <Input type="date" {...form.register('dueDate')} />
        </FormField>
        <FormField label="Hora do vencimento" error={errors.dueTime?.message} hint="Opcional">
          <Input type="time" step={300} {...form.register('dueTime')} />
        </FormField>
        <FormField label="Responsável">
          <NativeSelect {...form.register('assigneeId')}>
            <option value="">Ninguém</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
      <FormField label="Categoria">
        <NativeSelect {...form.register('categoryId')}>
          <option value="">Sem categoria</option>
          {taskCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      {projects.length > 0 && (
        <FormField label="Projeto">
          <NativeSelect {...form.register('projectId')}>
            <option value="">Nenhum</option>
            {projects
              .filter((p) => p.status !== 'cancelled' || p.id === task?.project_id)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </NativeSelect>
        </FormField>
      )}
      <FormField label="Evento relacionado">
        <NativeSelect {...form.register('eventId')}>
          <option value="">Nenhum</option>
          {upcomingEvents.map((e) => (
            <option key={e.id} value={e.id}>
              {new Date(e.starts_at).toLocaleDateString('pt-BR', { timeZone: e.all_day ? 'UTC' : undefined })} · {e.title}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Descrição">
        <Textarea rows={3} {...form.register('description')} />
      </FormField>
      <DialogFooter>
        {onDelete && (
          <Button type="button" variant="ghost" className="sm:mr-auto" onClick={onDelete}>
            <Trash2 /> Excluir
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={isSubmitting}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
