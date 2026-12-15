import { zodResolver } from '@hookform/resolvers/zod'
import { Bell, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import type { CategoryRow } from '@/infrastructure/supabase/database.types'
import type { EventInput } from '@/services/calendar/eventService'
import { cn, errorMessage } from '@/lib/utils'
import { PLANNER_COLOR } from '../lib/colors'
import { NO_RECURRENCE, type RecurrenceSpec } from '../lib/recurrence'
import { REMINDER_PRESETS, reminderLabel } from '../lib/reminderPresets'
import { combineInZone } from '../lib/time'
import { RecurrenceEditor } from './RecurrenceEditor'

const schema = z
  .object({
    title: z.string().trim().min(1, 'Informe um título').max(200),
    allDay: z.boolean(),
    startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
    startTime: z.string(),
    endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data inválida'),
    endTime: z.string(),
    timezone: z.string().min(1),
    location: z.string().max(500),
    description: z.string().max(10000),
    categoryId: z.string(),
    color: z.string(),
  })
  .refine(
    (v) => {
      if (v.allDay) return v.endDate >= v.startDate
      if (!/^\d{2}:\d{2}$/.test(v.startTime) || !/^\d{2}:\d{2}$/.test(v.endTime)) return false
      try {
        return combineInZone(v.endDate, v.endTime, v.timezone) >= combineInZone(v.startDate, v.startTime, v.timezone)
      } catch {
        return false
      }
    },
    { path: ['endTime'], message: 'O término deve ser depois do início' },
  )

type Values = z.infer<typeof schema>

export interface EventFormInitial {
  title?: string
  allDay: boolean
  startDate: string
  startTime: string
  endDate: string
  endTime: string
  timezone: string
  location?: string
  description?: string
  categoryId?: string | null
  color?: string | null
  recurrence?: RecurrenceSpec
  reminderMinutes?: number[]
}

export interface DestinationOption {
  id: string
  label: string
  kind: 'planner' | 'outlook'
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  initial: EventFormInitial
  categories: CategoryRow[]
  workspaceName: string
  /** Ocorrência isolada de uma série: não permite alterar a recorrência. */
  lockRecurrence?: boolean
  /** Destinos possíveis (criação). O primeiro é o padrão. */
  destinations?: DestinationOption[]
  /** Destino fixo (edição): rótulo exibido. */
  fixedDestination?: DestinationOption
  onSubmit: (input: EventInput, destinationId: string) => Promise<void>
}

export function EventFormDialog({ open, onOpenChange, title, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title} className="sm:max-w-xl">
        <EventForm onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function minutesBetween(date1: string, time1: string, date2: string, time2: string): number {
  const a = new Date(`${date1}T${time1 || '00:00'}:00`).getTime()
  const b = new Date(`${date2}T${time2 || '00:00'}:00`).getTime()
  return Math.round((b - a) / 60_000)
}

function addMinutesLocal(date: string, time: string, minutes: number): { date: string; time: string } {
  const d = new Date(`${date}T${time || '00:00'}:00`)
  d.setMinutes(d.getMinutes() + minutes)
  const p = (n: number) => String(n).padStart(2, '0')
  return { date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`, time: `${p(d.getHours())}:${p(d.getMinutes())}` }
}

function EventForm({
  initial,
  categories,
  workspaceName,
  lockRecurrence,
  destinations,
  fixedDestination,
  onSubmit,
  onClose,
}: Omit<Props, 'open' | 'onOpenChange' | 'title'> & { onClose: () => void }) {
  const [destinationId, setDestinationId] = useState(fixedDestination?.id ?? destinations?.[0]?.id ?? 'planner')
  const destination = fixedDestination ?? destinations?.find((d) => d.id === destinationId)
  const isOutlook = destination?.kind === 'outlook'
  const [recurrence, setRecurrence] = useState<RecurrenceSpec>(initial.recurrence ?? NO_RECURRENCE)
  const [reminders, setReminders] = useState<number[]>(initial.reminderMinutes ?? [])
  const timezones = useMemo(() => {
    const f = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf
    const list = f ? f('timeZone') : []
    return list.includes(initial.timezone) ? list : [initial.timezone, ...list]
  }, [initial.timezone])

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: initial.title ?? '',
      allDay: initial.allDay,
      startDate: initial.startDate,
      startTime: initial.startTime,
      endDate: initial.endDate,
      endTime: initial.endTime,
      timezone: initial.timezone,
      location: initial.location ?? '',
      description: initial.description ?? '',
      categoryId: initial.categoryId ?? '',
      color: initial.color ?? '',
    },
  })
  const { errors, isSubmitting } = form.formState
  const allDay = form.watch('allDay')
  const selectedColor = form.watch('color')
  const categoryId = form.watch('categoryId')
  const eventCategories = categories.filter((c) => c.kind !== 'task')

  /** Ao mudar o início, preserva a duração movendo o término. */
  function shiftStart(field: 'startDate' | 'startTime', value: string) {
    const v = form.getValues()
    const duration = Math.max(0, minutesBetween(v.startDate, v.startTime, v.endDate, v.endTime))
    form.setValue(field, value, { shouldDirty: true })
    const next = form.getValues()
    const end = addMinutesLocal(next.startDate, next.startTime, duration)
    form.setValue('endDate', end.date, { shouldDirty: true })
    if (!next.allDay) form.setValue('endTime', end.time, { shouldDirty: true })
  }

  async function submit(v: Values) {
    if (recurrence.freq === 'weekly' && recurrence.byWeekday.length === 0) {
      toast.error('Escolha ao menos um dia da semana.')
      return
    }
    try {
      await onSubmit({
        title: v.title,
        description: v.description,
        location: v.location,
        allDay: v.allDay,
        startDate: v.startDate,
        startTime: v.startTime,
        endDate: v.endDate,
        endTime: v.endTime,
        timezone: v.timezone,
        recurrence: lockRecurrence ? NO_RECURRENCE : recurrence,
        categoryId: v.categoryId || null,
        color: v.color || null,
        reminderMinutes: reminders,
      }, destinationId)
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const available = REMINDER_PRESETS.filter((p) => !reminders.includes(p.minutes))

  return (
    <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
      {!fixedDestination && destinations && destinations.length > 1 && (
        <FormField label="Salvar em" hint={isOutlook ? 'O evento será criado diretamente no Outlook desta conta.' : undefined}>
          <NativeSelect value={destinationId} onChange={(e) => setDestinationId(e.target.value)}>
            {destinations.map((d) => (
              <option key={d.id} value={d.id}>
                {d.label}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      )}

      <FormField label="Título" error={errors.title?.message}>
        <Input autoFocus placeholder="Ex.: Consulta médica" {...form.register('title')} />
      </FormField>

      <div className="flex items-center justify-between">
        <Label htmlFor="all-day">Dia inteiro</Label>
        <Controller
          control={form.control}
          name="allDay"
          render={({ field }) => <Switch id="all-day" checked={field.value} onCheckedChange={field.onChange} />}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Início" error={errors.startDate?.message}>
          <Input type="date" value={form.watch('startDate')} onChange={(e) => shiftStart('startDate', e.target.value)} />
        </FormField>
        {!allDay ? (
          <FormField label="Hora de início">
            <Input type="time" step={300} value={form.watch('startTime')} onChange={(e) => shiftStart('startTime', e.target.value)} />
          </FormField>
        ) : (
          <div />
        )}
        <FormField label="Término" error={errors.endDate?.message}>
          <Input type="date" {...form.register('endDate')} />
        </FormField>
        {!allDay && (
          <FormField label="Hora de término" error={errors.endTime?.message}>
            <Input type="time" step={300} {...form.register('endTime')} />
          </FormField>
        )}
      </div>
      {allDay && errors.endTime?.message && <p className="-mt-2 text-xs font-medium text-danger-strong">{errors.endTime.message}</p>}

      {!allDay && (
        <FormField label="Fuso horário">
          <NativeSelect {...form.register('timezone')}>
            {timezones.map((tz) => (
              <option key={tz} value={tz}>
                {tz.replaceAll('_', ' ')}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      )}

      {lockRecurrence ? (
        <p className="rounded-md bg-surface-secondary p-3 text-xs text-fg-muted">
          Você está editando somente esta ocorrência. A série continua igual.
        </p>
      ) : (
        <RecurrenceEditor value={recurrence} onChange={setRecurrence} />
      )}

      {!isOutlook && (
      <FormField label="Categoria">
        <NativeSelect {...form.register('categoryId')}>
          <option value="">Sem categoria</option>
          {eventCategories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      )}

      {!isOutlook && (
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Cor</legend>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={!selectedColor}
            onClick={() => form.setValue('color', '', { shouldDirty: true })}
            className={cn(
              'h-9 rounded-full border border-border px-3 text-xs font-medium',
              !selectedColor && 'ring-2 ring-fg ring-offset-2 ring-offset-surface',
            )}
          >
            {categoryId ? 'Da categoria' : 'Padrão'}
          </button>
          {[PLANNER_COLOR, '#A3B5A5', '#BBC9D2', '#D9C5C0', '#B9C5A6', '#C8C1D8', '#E4C6A5', '#536B5B'].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Cor ${c}`}
              aria-pressed={selectedColor === c}
              onClick={() => form.setValue('color', c, { shouldDirty: true })}
              className={cn('size-9 rounded-full', selectedColor === c && 'ring-2 ring-fg ring-offset-2 ring-offset-surface')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>
      )}

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Lembretes</legend>
        {isOutlook && <p className="-mt-1 text-xs text-fg-muted">O Outlook guarda um lembrete por evento (o mais próximo do início).</p>}
        <div className="flex flex-wrap gap-2">
          {reminders.map((m) => (
            <span key={m} className="inline-flex h-9 items-center gap-1 rounded-full bg-surface-secondary pl-3 pr-1 text-xs font-medium">
              <Bell className="size-3.5 text-fg-muted" aria-hidden />
              {reminderLabel(m)}
              <button
                type="button"
                aria-label={`Remover lembrete ${reminderLabel(m)}`}
                onClick={() => setReminders(reminders.filter((x) => x !== m))}
                className="grid size-7 place-items-center rounded-full hover:bg-border"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
          {reminders.length < (isOutlook ? 1 : 5) && available.length > 0 && (
            <NativeSelect
              aria-label="Adicionar lembrete"
              className="h-9 w-44 text-xs"
              value=""
              onChange={(e) => e.target.value && setReminders([...reminders, Number(e.target.value)])}
            >
              <option value="">+ Adicionar lembrete</option>
              {available.map((p) => (
                <option key={p.minutes} value={p.minutes}>
                  {p.label}
                </option>
              ))}
            </NativeSelect>
          )}
        </div>
      </fieldset>

      <FormField label="Local" error={errors.location?.message}>
        <Input placeholder="Endereço ou link" {...form.register('location')} />
      </FormField>
      <FormField label="Descrição" error={errors.description?.message}>
        <Textarea rows={3} {...form.register('description')} />
      </FormField>

      <p className="text-xs text-fg-muted">
        Salvo em: <strong className="font-medium text-fg">{destination?.label ?? `My Planner · ${workspaceName}`}</strong>
      </p>

      <DialogFooter>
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
