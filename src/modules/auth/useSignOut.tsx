import { useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { pendingOperationCount } from '@/infrastructure/sync/runtime'
import { errorMessage } from '@/lib/utils'
import { signOut } from './session'

/** Sair com aviso quando há alterações ainda não sincronizadas. */
export function useSignOut() {
  const navigate = useNavigate()
  const [pending, setPending] = useState(0)
  const [open, setOpen] = useState(false)

  async function doSignOut() {
    try {
      await signOut()
      navigate('/entrar', { replace: true })
    } catch (error) {
      toast.error(errorMessage(error))
    }
  }

  async function requestSignOut() {
    const count = await pendingOperationCount()
    if (count > 0) {
      setPending(count)
      setOpen(true)
      return
    }
    await doSignOut()
  }

  const dialog = (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      title="Há alterações não sincronizadas"
      description={`${pending} alteração(ões) ainda não chegaram ao servidor. Elas continuarão salvas neste dispositivo e serão enviadas quando você entrar novamente com esta conta.`}
      confirmLabel="Sair mesmo assim"
      onConfirm={doSignOut}
    />
  )

  return { requestSignOut, dialog }
}
