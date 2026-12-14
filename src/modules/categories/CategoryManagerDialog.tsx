import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import type { CategoryKind, CategoryRow } from '@/infrastructure/supabase/database.types'
import { categoryService } from '@/services/calendar/categoryService'
import { errorMessage } from '@/lib/utils'

const COLORS = ['#A3B5A5', '#D9C5C0', '#BBC9D2', '#D7CBAF', '#B9C5A6', '#C8C1D8', '#E4C6A5', '#D6C5AA', '#536B5B']
const KIND_LABEL: Record<CategoryKind, string> = { any: 'Eventos e tarefas', event: 'Somente eventos', task: 'Somente tarefas' }

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  categories: CategoryRow[]
}

export function CategoryManagerDialog({ open, onOpenChange, workspaceId, categories }: Props) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])
  const [kind, setKind] = useState<CategoryKind>('any')

  async function run(action: () => Promise<unknown>) {
    try {
      await action()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Categorias" description="Categorias pertencem ao workspace e ficam visíveis para os membros.">
        <div className="flex flex-col gap-4">
          {categories.length === 0 && (
            <Button variant="outline" onClick={() => run(() => categoryService.createSuggested(workspaceId))}>
              <Sparkles /> Criar categorias sugeridas
            </Button>
          )}
          <ul className="flex flex-col divide-y divide-border">
            {categories.map((c) => (
              <li key={c.id} className="flex items-center gap-2 py-2">
                <input
                  type="color"
                  aria-label={`Cor de ${c.name}`}
                  value={c.color}
                  onChange={(e) => run(() => categoryService.update(c.id, { color: e.target.value.toUpperCase() }))}
                  className="size-9 shrink-0 cursor-pointer rounded-full border-0 bg-transparent p-0 [&::-webkit-color-swatch]:rounded-full [&::-webkit-color-swatch]:border-0 [&::-webkit-color-swatch-wrapper]:p-0"
                />
                <Input
                  defaultValue={c.name}
                  aria-label="Nome da categoria"
                  className="h-10"
                  onBlur={(e) => {
                    const v = e.target.value.trim()
                    if (v && v !== c.name) void run(() => categoryService.update(c.id, { name: v }))
                  }}
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Excluir ${c.name}`}
                  onClick={() => run(() => categoryService.remove(c.id))}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
          <form
            className="flex flex-col gap-2 rounded-lg bg-surface-secondary p-3"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              void run(async () => {
                await categoryService.create(workspaceId, { name, color, kind, sort_order: categories.length })
                setName('')
              })
            }}
          >
            <span className="text-sm font-medium">Nova categoria</span>
            <Input placeholder="Nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} aria-label="Nome da nova categoria" />
            <div className="flex flex-wrap gap-1.5">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Cor ${c}`}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className={`size-8 rounded-full ${color === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-surface-secondary' : ''}`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <NativeSelect aria-label="Uso da categoria" value={kind} onChange={(e) => setKind(e.target.value as CategoryKind)}>
              {Object.entries(KIND_LABEL).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </NativeSelect>
            <Button type="submit" disabled={!name.trim()}>
              <Plus /> Adicionar
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  )
}
