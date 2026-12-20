import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input, Textarea } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import type { GoalRow, ProjectRow } from '@/infrastructure/supabase/database.types'
import { errorMessage } from '@/lib/utils'

export type GoalValues = Pick<GoalRow, 'title' | 'description' | 'project_id' | 'target_date' | 'unit' | 'start_value' | 'current_value' | 'target_value'>

interface Props {
  goal?: GoalRow
  projects: ProjectRow[]
  onClose: () => void
  onSubmit: (v: GoalValues) => Promise<void>
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')))

export function GoalFormDialog(props: Props) {
  return (
    <Dialog open onOpenChange={(o) => !o && props.onClose()}>
      <DialogContent title={props.goal ? 'Editar meta' : 'Nova meta'} description="O progresso é calculado entre o valor inicial e o alvo — serve para metas que aumentam ou diminuem.">
        <GoalForm {...props} />
      </DialogContent>
    </Dialog>
  )
}

function GoalForm({ goal, projects, onClose, onSubmit }: Props) {
  const [title, setTitle] = useState(goal?.title ?? '')
  const [description, setDescription] = useState(goal?.description ?? '')
  const [projectId, setProjectId] = useState(goal?.project_id ?? '')
  const [targetDate, setTargetDate] = useState(goal?.target_date ?? '')
  const [unit, setUnit] = useState(goal?.unit ?? '%')
  const [start, setStart] = useState(String(goal?.start_value ?? 0))
  const [current, setCurrent] = useState(String(goal?.current_value ?? 0))
  const [target, setTarget] = useState(String(goal?.target_value ?? 100))
  const [busy, setBusy] = useState(false)

  const s = num(start)
  const c = num(current)
  const t = num(target)
  const numbersError = [s, c, t].some((n) => !Number.isFinite(n)) ? 'Informe números válidos' : s === t ? 'O alvo precisa ser diferente do valor inicial' : undefined
  const valid = title.trim() && !numbersError

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    try {
      await onSubmit({
        title,
        description,
        project_id: projectId || null,
        target_date: targetDate || null,
        unit: unit.trim(),
        start_value: s,
        current_value: c,
        target_value: t,
      })
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <FormField label="Meta">
        <Input autoFocus maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Ler 12 livros em 2027" />
      </FormField>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <FormField label="Início">
          <Input inputMode="decimal" value={start} onChange={(e) => setStart(e.target.value)} />
        </FormField>
        <FormField label="Atual">
          <Input inputMode="decimal" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </FormField>
        <FormField label="Alvo">
          <Input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
        </FormField>
        <FormField label="Unidade">
          <Input maxLength={30} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="livros, kg, %" />
        </FormField>
      </div>
      {numbersError && (
        <p role="alert" className="-mt-2 text-xs font-medium text-danger-strong">
          {numbersError}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Data-alvo">
          <Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
        </FormField>
        <FormField label="Projeto">
          <NativeSelect value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            <option value="">Nenhum</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        </FormField>
      </div>
      <FormField label="Descrição">
        <Textarea rows={3} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </FormField>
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
