import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input, Textarea } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import type { CategoryRow, NotebookRow } from '@/infrastructure/supabase/database.types'
import { cn, errorMessage } from '@/lib/utils'

const COVERS = ['#A3B5A5', '#536B5B', '#BBC9D2', '#D9C5C0', '#D6C5AA', '#B9C5A6', '#C8C1D8', '#E4C6A5']

interface Values {
  title: string
  color: string
  description: string
  categoryId: string | null
}

interface Props {
  open: boolean
  onOpenChange: (o: boolean) => void
  notebook?: NotebookRow
  categories: CategoryRow[]
  onSubmit: (values: Values) => Promise<void>
}

export function NotebookFormDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={rest.notebook ? 'Editar caderno' : 'Novo caderno'}>
        <NotebookForm {...rest} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  )
}

function NotebookForm({ notebook, categories, onSubmit, onClose }: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [title, setTitle] = useState(notebook?.title ?? '')
  const [color, setColor] = useState(notebook?.color ?? COVERS[0])
  const [description, setDescription] = useState(notebook?.description ?? '')
  const [categoryId, setCategoryId] = useState(notebook?.category_id ?? '')
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    try {
      await onSubmit({ title, color, description, categoryId: categoryId || null })
      onClose()
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      <FormField label="Título">
        <Input autoFocus value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Ex.: Reuniões de 2027" />
      </FormField>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Capa</legend>
        <div className="flex flex-wrap gap-2">
          {COVERS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Capa ${c}`}
              aria-pressed={color === c}
              onClick={() => setColor(c)}
              className={cn('h-12 w-9 rounded-md ring-offset-2 ring-offset-surface', color === c && 'ring-2 ring-fg')}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </fieldset>
      <FormField label="Categoria">
        <NativeSelect value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
          <option value="">Sem categoria</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </NativeSelect>
      </FormField>
      <FormField label="Descrição">
        <Textarea rows={2} maxLength={1000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" loading={busy} disabled={!title.trim()}>
          Salvar
        </Button>
      </DialogFooter>
    </form>
  )
}
