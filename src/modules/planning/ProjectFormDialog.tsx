import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input, Textarea } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import type { ProjectRow, ProjectStatus } from '@/infrastructure/supabase/database.types'
import { PROJECT_STATUS_LABEL } from '@/services/planning/planningRules'
import type { WorkspaceMember } from '@/types/workspace'
import { cn, errorMessage } from '@/lib/utils'

const COLORS = ['#A3B5A5', '#536B5B', '#BBC9D2', '#D9C5C0', '#D6C5AA', '#B9C5A6', '#C8C1D8', '#E4C6A5']
export type ProjectValues = Pick<ProjectRow, 'name' | 'description' | 'status' | 'color' | 'start_date' | 'due_date' | 'owner_id'>

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  project?: ProjectRow
  members: WorkspaceMember[]
  onSubmit: (v: ProjectValues) => Promise<void>
}

export function ProjectFormDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={rest.project ? 'Editar projeto' : 'Novo projeto'}>
        <ProjectForm {...rest} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function ProjectForm({ project, members, onSubmit, onClose }: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [v, setV] = useState<ProjectValues>({
    name: project?.name ?? '',
    description: project?.description ?? '',
    status: project?.status ?? 'active',
    color: project?.color ?? COLORS[0],
    start_date: project?.start_date ?? null,
    due_date: project?.due_date ?? null,
    owner_id: project?.owner_id ?? null,
  })
  const [busy, setBusy] = useState(false)
  const invalidDates = !!(v.start_date && v.due_date && v.start_date > v.due_date)
  const set = (patch: Partial<ProjectValues>) => setV((s) => ({ ...s, ...patch }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!v.name.trim() || invalidDates) return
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
      <FormField label="Nome">
        <Input autoFocus maxLength={120} value={v.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Mudança de apartamento" />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Status">
          <NativeSelect value={v.status} onChange={(e) => set({ status: e.target.value as ProjectStatus })}>
            {Object.entries(PROJECT_STATUS_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Responsável">
          <NativeSelect value={v.owner_id ?? ''} onChange={(e) => set({ owner_id: e.target.value || null })}>
            <option value="">Ninguém</option>
            {members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.fullName}
              </option>
            ))}
          </NativeSelect>
        </FormField>
        <FormField label="Início">
          <Input type="date" value={v.start_date ?? ''} onChange={(e) => set({ start_date: e.target.value || null })} />
        </FormField>
        <FormField label="Prazo" error={invalidDates ? 'O prazo deve ser depois do início' : undefined}>
          <Input type="date" value={v.due_date ?? ''} onChange={(e) => set({ due_date: e.target.value || null })} />
        </FormField>
      </div>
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
      <FormField label="Descrição">
        <Textarea rows={3} maxLength={5000} value={v.description} onChange={(e) => set({ description: e.target.value })} />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy} disabled={!v.name.trim() || invalidDates}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
