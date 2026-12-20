import { zodResolver } from '@hookform/resolvers/zod'
import { Check } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { WorkspaceIcon } from '@/components/shared/WorkspaceIcon'
import { WORKSPACE_ICON_SET } from '@/components/shared/workspaceIcons'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input, Textarea } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { NativeSelect } from '@/components/ui/select'
import { WORKSPACE_COLORS, WORKSPACE_ICONS, workspaceSchema, type WorkspaceValues } from '@/schemas/workspace'
import { cn, errorMessage } from '@/lib/utils'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  submitLabel: string
  initial?: Partial<WorkspaceValues>
  /** Workspace pessoal não muda de tipo. */
  lockType?: boolean
  onSubmit: (values: WorkspaceValues) => Promise<void>
}

const DEFAULTS: WorkspaceValues = {
  name: '',
  description: '',
  type: 'professional',
  color: '#A3B5A5',
  icon: 'briefcase',
}

export function WorkspaceFormDialog({ open, onOpenChange, title, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={title}>
        {/* O conteúdo é desmontado ao fechar: cada abertura começa com os valores iniciais. */}
        <WorkspaceForm onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function WorkspaceForm({
  submitLabel,
  initial,
  lockType,
  onSubmit,
  onClose,
}: Omit<Props, 'open' | 'onOpenChange' | 'title'> & { onClose: () => void }) {
  const form = useForm<WorkspaceValues>({ resolver: zodResolver(workspaceSchema), defaultValues: { ...DEFAULTS, ...initial } })
  const { errors, isSubmitting } = form.formState
  const color = form.watch('color')
  const icon = form.watch('icon')

  async function submit(values: WorkspaceValues) {
    try {
      await onSubmit(values)
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
        <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
          <FormField label="Nome" error={errors.name?.message}>
            <Input autoFocus {...form.register('name')} />
          </FormField>
          {!lockType && (
            <FormField label="Tipo" error={errors.type?.message}>
              <NativeSelect {...form.register('type')}>
                <option value="professional">Profissional</option>
                <option value="shared">Compartilhado</option>
              </NativeSelect>
            </FormField>
          )}
          <FormField label="Descrição (opcional)" error={errors.description?.message}>
            <Textarea rows={2} {...form.register('description')} />
          </FormField>

          <fieldset className="flex flex-col gap-2">
            <Label asChild>
              <legend>Cor</legend>
            </Label>
            <div className="flex flex-wrap gap-2">
              {WORKSPACE_COLORS.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  aria-label={c.label}
                  aria-pressed={color === c.value}
                  onClick={() => form.setValue('color', c.value, { shouldDirty: true })}
                  className={cn(
                    'grid size-10 place-items-center rounded-full ring-offset-2 ring-offset-surface transition-shadow',
                    color === c.value && 'ring-2 ring-fg',
                  )}
                  style={{ backgroundColor: c.value }}
                >
                  {color === c.value && <Check className="size-4 text-[#343a35] mix-blend-luminosity" aria-hidden />}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <Label asChild>
              <legend>Ícone</legend>
            </Label>
            <div className="flex flex-wrap gap-2">
              {[...WORKSPACE_ICONS, ...(icon && !(WORKSPACE_ICONS as readonly string[]).includes(icon) ? [icon] : [])].map((name) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`Ícone ${WORKSPACE_ICON_SET[name]?.label ?? name}`}
                  title={WORKSPACE_ICON_SET[name]?.label}
                  aria-pressed={icon === name}
                  onClick={() => form.setValue('icon', name, { shouldDirty: true })}
                  className={cn('rounded-md p-1 ring-offset-2 ring-offset-surface', icon === name && 'ring-2 ring-fg')}
                >
                  <WorkspaceIcon icon={name} color={color} className="size-9" />
                </button>
              ))}
            </div>
          </fieldset>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
  )
}
