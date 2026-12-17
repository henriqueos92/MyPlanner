import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { Segmented } from '@/components/ui/segmented'
import type { GoalRow, HabitRow } from '@/infrastructure/supabase/database.types'
import { cn, errorMessage } from '@/lib/utils'
import { WEEKDAY_NAME, WEEKDAY_SHORT } from '@/services/planning/planningRules'

const COLORS = ['#B9C5A6', '#A3B5A5', '#536B5B', '#BBC9D2', '#D9C5C0', '#D6C5AA', '#C8C1D8', '#E4C6A5']
export type HabitValues = Pick<HabitRow, 'name' | 'color' | 'frequency' | 'weekdays' | 'times_per_week' | 'goal_id'>

interface Props {
  habit?: HabitRow
  goals: GoalRow[]
  onClose: () => void
  onSubmit: (v: HabitValues) => Promise<void>
}

export function HabitFormDialog(props: Props) {
  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent title={props.habit ? 'Editar hábito' : 'Novo hábito'} description="Hábitos são pessoais: só você vê os seus, mesmo em workspaces compartilhados.">
        <HabitForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function HabitForm({ habit, goals, onClose, onSubmit }: Props) {
  const [v, setV] = useState<HabitValues>({
    name: habit?.name ?? '',
    color: habit?.color ?? COLORS[0],
    frequency: habit?.frequency ?? 'daily',
    weekdays: habit?.weekdays ?? [0, 1, 2, 3, 4, 5, 6],
    times_per_week: habit?.times_per_week ?? 3,
    goal_id: habit?.goal_id ?? null,
  })
  const [busy, setBusy] = useState(false)
  const set = (p: Partial<HabitValues>) => setV((s) => ({ ...s, ...p }))
  const toggleDay = (d: number) => set({ weekdays: v.weekdays.includes(d) ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d].sort() })
  const valid = v.name.trim() && (v.frequency === 'weekly' || v.weekdays.length > 0)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    try {
      await onSubmit(v)
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <FormField label="Hábito">
        <Input autoFocus maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Caminhar 30 minutos" />
      </FormField>
      <Segmented
        label="Frequência"
        value={v.frequency}
        onChange={(frequency) => set({ frequency })}
        options={[
          { value: 'daily', label: 'Em dias da semana' },
          { value: 'weekly', label: 'Vezes por semana' },
        ]}
      />
      {v.frequency === 'daily' ? (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Dias</legend>
          <div className="flex gap-1.5">
            {WEEKDAY_SHORT.map((label, d) => (
              <button
                key={d}
                type="button"
                aria-label={WEEKDAY_NAME[d]}
                aria-pressed={v.weekdays.includes(d)}
                onClick={() => toggleDay(d)}
                className={cn(
                  'size-10 rounded-full border border-border text-sm font-medium',
                  v.weekdays.includes(d) ? 'border-primary bg-primary text-primary-foreground' : 'bg-surface text-fg-muted',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {v.weekdays.length === 0 && <p className="mt-1 text-xs font-medium text-danger-strong">Escolha ao menos um dia</p>}
        </fieldset>
      ) : (
        <FormField label="Vezes por semana">
          <NativeSelect value={v.times_per_week} onChange={(e) => set({ times_per_week: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5, 6, 7].map((n) => (
              <option key={n} value={n}>
                {n}× por semana
              </option>
            ))}
          </NativeSelect>
        </FormField>
      )}
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Cor</legend>
        <div className="flex flex-wrap gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Cor ${c}`}
              aria-pressed={v.color === c}
              onClick={() => set({ color: c })}
              className={cn('size-9 rounded-full ring-offset-2 ring-offset-surface', v.color === c && 'ring-2 ring-fg')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>
      {goals.length > 0 && (
        <FormField label="Contribui para a meta">
          <NativeSelect value={v.goal_id ?? ''} onChange={(e) => set({ goal_id: e.target.value || null })}>
            <option value="">Nenhuma</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                {g.title}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy} disabled={!valid}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
