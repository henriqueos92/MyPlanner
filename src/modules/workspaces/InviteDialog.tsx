import { zodResolver } from '@hookform/resolvers/zod'
import { Copy, MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import { FormField } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/select'
import { inviteSchema, type InviteValues } from '@/schemas/workspace'
import { permissions } from '@/services/workspace/permissions'
import { workspaceService, type InviteResult } from '@/services/workspace/workspaceService'
import { ROLE_DESCRIPTION, ROLE_LABEL, type WorkspaceRole } from '@/types/workspace'
import { errorMessage } from '@/lib/utils'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  actorRole: WorkspaceRole
  onInvited: () => void
}

export function InviteDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Convidar pessoa"
        description="O convite vale por 7 dias e só pode ser aceito pelo e-mail informado."
      >
        <InviteForm onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  )
}

function InviteForm({
  workspaceId,
  actorRole,
  onInvited,
  onClose,
}: Omit<Props, 'open' | 'onOpenChange'> & { onClose: () => void }) {
  const [result, setResult] = useState<InviteResult | null>(null)
  const roles = permissions.assignableRoles(actorRole)
  const form = useForm<InviteValues>({ resolver: zodResolver(inviteSchema), defaultValues: { email: '', role: 'editor' } })
  const { errors, isSubmitting } = form.formState
  const role = form.watch('role')

  async function submit(values: InviteValues) {
    try {
      setResult(await workspaceService.invite(workspaceId, values.email, values.role))
      onInvited()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function copy(link: string) {
    try {
      await navigator.clipboard.writeText(link)
      toast.success('Link copiado.')
    } catch {
      toast.error('Não foi possível copiar. Selecione o link e copie manualmente.')
    }
  }

  if (result) {
    return (
          <div className="flex flex-col gap-4">
            <Alert tone="success">
              {result.emailSent
                ? 'Convite criado e e-mail enviado.'
                : 'Convite criado. Envie o link abaixo para a pessoa convidada.'}
            </Alert>
            <div className="flex gap-2">
              <Input readOnly value={result.link} aria-label="Link do convite" onFocus={(e) => e.currentTarget.select()} />
              <Button variant="outline" size="icon" onClick={() => void copy(result.link)} aria-label="Copiar link">
                <Copy />
              </Button>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setResult(null)
                  form.reset({ email: '', role: 'editor' })
                }}
              >
                <MailCheck /> Convidar outra pessoa
              </Button>
              <Button onClick={onClose}>Concluir</Button>
            </DialogFooter>
          </div>
    )
  }

  return (
          <form className="flex flex-col gap-4" onSubmit={form.handleSubmit(submit)} noValidate>
            <FormField label="E-mail" error={errors.email?.message}>
              <Input type="email" autoComplete="off" inputMode="email" autoCapitalize="none" autoFocus {...form.register('email')} />
            </FormField>
            <FormField label="Papel" hint={ROLE_DESCRIPTION[role]} error={errors.role?.message}>
              <NativeSelect {...form.register('role')}>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </NativeSelect>
            </FormField>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" loading={isSubmitting}>
                Criar convite
              </Button>
            </DialogFooter>
          </form>
  )
}
