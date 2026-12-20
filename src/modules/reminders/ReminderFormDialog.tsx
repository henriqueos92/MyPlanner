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
import type { EventRow, ReminderRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { rruleToSpec, specToRRule, type RecurrenceFreq } from '@/modules/calendar/lib/recurrence'
import { dateKey, timeKey } from '@/modules/calendar/lib/time'
import type { ReminderInput } from '@/services/reminders/reminderService'
import { errorMessage } from '@/lib/utils'

const schema = z.object({
  title: z.string().trim().min(1, 'Informe um título').max(200),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Informe a data'),
  time: z.string().regex(/^\d{2}:\d{2}$/, 'Informe a hora'),
  repeat: z.enum(['none', 'daily', 'weekly', 'monthly', 'yearly']),
  notes: z.string().max(5000),
  link: z.string(),
})
type Values = z.infer<typeof schema>

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  reminder: ReminderRow | null
  events: EventRow[]
  tasks: TaskRow[]
  onSubmit: (input: ReminderInput) => Promise<void>
  onDelete?: () => void
}

export function ReminderFormDialog({ open, onOpenChange, reminder, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={reminder ? 'Editar lembrete' : 'Novo lembrete'}>
        <ReminderForm reminder={reminder} onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function ReminderForm({ reminder, events, tasks, onSubmit, onDelete, onClose }: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [at] = useState(() => (reminder ? new Date(reminder.remind_at) : new Date(Date.now() + 60 * 60_000)))
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: reminder?.title ?? '',
      date: dateKey(at),
      time: reminder ? timeKey(at) : `${String(at.getHours()).padStart(2, '0')}:00`,
      repeat: rruleToSpec(reminder?.recurrence_rule).freq,
      notes: reminder?.notes ?? '',
      link: reminder?.event_id ? `event:${reminder.event_id}` : reminder?.task_id ? `task:${reminder.task_id}` : '',
    },
  })
  const { errors, isSubmitting } = form.formState

  async function submit(v: Values) {
    const [y, m, d] = v.date.split('-').map(Number)
    const [hh, mm] = v.time.split(':').map(Number)
    const [kind, id] = v.link.split(':')
    try {
      await onSubmit({
        title: v.title,
        notes: v.notes,
        remindAt: new Date(y, m - 1, d, hh, mm),
        recurrenceRule: specToRRule({ freq: v.repeat as RecurrenceFreq, interval: 1, byWeekday: [], end: { type: 'never' } }),
        eventId: kind === 'event' ? id : null,
        taskId: kind === 'task' ? id : null,
      })
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const openTasks = tasks.filter((t) => !t.deleted_at && (t.status === 'todo' || t.status === 'in_progress' || t.id === reminder?.task_id))
  const recentEvents = events
    .filter((e) => !e.deleted_at && (e.id === reminder?.event_id || new Date(e.ends_at) > new Date()))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
    .slice(0, 100)

  return (
    <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
      <FormField label="Lembrar de" error={errors.title?.message}>
        <Input autoFocus placeholder="Ex.: Pagar conta de luz" {...form.register('title')} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Data" error={errors.date?.message}>
          <Input type="date" {...form.register('date')} />
        </FormField>
        <FormField label="Hora" error={errors.time?.message}>
          <Input type="time" step={300} {...form.register('time')} />
        </FormField>
      </div>
      <FormField label="Repetir">
        <NativeSelect {...form.register('repeat')}>
          <option value="none">Não se repete</option>
          <option value="daily">Diariamente</option>
          <option value="weekly">Semanalmente</option>
          <option value="monthly">Mensalmente</option>
          <option value="yearly">Anualmente</option>
        </NativeSelect>
      </FormField>
      <FormField label="Relacionado a">
        <NativeSelect {...form.register('link')}>
          <option value="">Nada</option>
          {recentEvents.length > 0 && (
            <optgroup label="Eventos">
              {recentEvents.map((e) => (
                <option key={e.id} value={`event:${e.id}`}>
                  {e.title}
                </option>
              ))}
            </optgroup>
          )}
          {openTasks.length > 0 && (
            <optgroup label="Tarefas">
              {openTasks.map((t) => (
                <option key={t.id} value={`task:${t.id}`}>
                  {t.title}
                </option>
              ))}
            </optgroup>
          )}
        </NativeSelect>
      </FormField>
      <FormField label="Observações">
        <Textarea rows={2} {...form.register('notes')} />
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
