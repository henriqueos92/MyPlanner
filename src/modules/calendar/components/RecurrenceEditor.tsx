import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { describeRecurrence, type RecurrenceFreq, type RecurrenceSpec } from '../lib/recurrence'

const DAYS = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']
const DAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']

interface Props {
  value: RecurrenceSpec
  onChange: (value: RecurrenceSpec) => void
}

export function RecurrenceEditor({ value, onChange }: Props) {
  const set = (patch: Partial<RecurrenceSpec>) => onChange({ ...value, ...patch })
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="rec-freq">Repetir</Label>
          <NativeSelect id="rec-freq" value={value.freq} onChange={(e) => set({ freq: e.target.value as RecurrenceFreq })}>
            <option value="none">Não se repete</option>
            <option value="daily">Diariamente</option>
            <option value="weekly">Semanalmente</option>
            <option value="monthly">Mensalmente</option>
            <option value="yearly">Anualmente</option>
          </NativeSelect>
        </div>
        {value.freq !== 'none' && (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rec-interval">A cada</Label>
            <Input
              id="rec-interval"
              type="number"
              min={1}
              max={365}
              inputMode="numeric"
              value={value.interval}
              onChange={(e) => set({ interval: Math.max(1, Number(e.target.value) || 1) })}
            />
          </div>
        )}
      </div>

      {value.freq === 'weekly' && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">Dias da semana</legend>
          <div className="flex gap-1.5">
            {DAYS.map((d, i) => {
              const on = value.byWeekday.includes(i)
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  aria-label={DAY_NAMES[i]}
                  onClick={() => set({ byWeekday: on ? value.byWeekday.filter((x) => x !== i) : [...value.byWeekday, i] })}
                  className={cn(
                    'grid size-10 place-items-center rounded-full border border-border text-sm font-medium',
                    on && 'border-primary bg-primary text-primary-foreground',
                  )}
                >
                  {d}
                </button>
              )
            })}
          </div>
        </fieldset>
      )}

      {value.freq !== 'none' && (
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="rec-end">Termina</Label>
            <NativeSelect
              id="rec-end"
              value={value.end.type}
              onChange={(e) => {
                const t = e.target.value
                set({
                  end:
                    t === 'count'
                      ? { type: 'count', count: 10 }
                      : t === 'until'
                        ? { type: 'until', date: new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10) }
                        : { type: 'never' },
                })
              }}
            >
              <option value="never">Nunca</option>
              <option value="until">Em uma data</option>
              <option value="count">Após repetições</option>
            </NativeSelect>
          </div>
          {value.end.type === 'until' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rec-until">Até</Label>
              <Input id="rec-until" type="date" value={value.end.date} onChange={(e) => set({ end: { type: 'until', date: e.target.value } })} />
            </div>
          )}
          {value.end.type === 'count' && (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="rec-count">Repetições</Label>
              <Input
                id="rec-count"
                type="number"
                min={1}
                max={999}
                inputMode="numeric"
                value={value.end.count}
                onChange={(e) => set({ end: { type: 'count', count: Math.max(1, Number(e.target.value) || 1) } })}
              />
            </div>
          )}
        </div>
      )}
      {value.freq !== 'none' && <p className="text-xs text-fg-muted">{describeRecurrence(value)}</p>}
    </div>
  )
}
