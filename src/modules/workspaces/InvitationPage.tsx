import { MailX, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { EmptyState, FullPageSpinner } from '@/components/ui/states'
import { workspaceService } from '@/services/workspace/workspaceService'
import { useAuthStore } from '@/stores/authStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { ROLE_LABEL, type WorkspaceRole } from '@/types/workspace'
import { errorMessage } from '@/lib/utils'

type Preview = { workspace_name: string; role: WorkspaceRole; email: string; status: string } | null

const STATUS_MESSAGE: Record<string, string> = {
  accepted: 'Este convite já foi utilizado.',
  revoked: 'Este convite foi revogado por quem o enviou.',
  expired: 'Este convite expirou. Peça um novo convite.',
}

export function InvitationPage() {
  const { token = '' } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { load, setActive } = useWorkspaceStore()
  const [preview, setPreview] = useState<Preview | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  const [accepting, setAccepting] = useState(false)

  useEffect(() => {
    workspaceService
      .previewInvitation(token)
      .then(setPreview)
      .catch((e) => setError(errorMessage(e)))
  }, [token])

  if (error) return <Alert tone="error">{error}</Alert>
  if (preview === undefined) return <FullPageSpinner />
  if (preview === null || preview.status !== 'pending') {
    return (
      <Card>
        <EmptyState
          icon={MailX}
          title="Convite indisponível"
          description={preview ? STATUS_MESSAGE[preview.status] : 'O link é inválido ou o workspace não existe mais.'}
          action={
            <Button asChild variant="outline">
              <Link to="/">Ir para o início</Link>
            </Button>
          }
        />
      </Card>
    )
  }

  const wrongAccount = user?.email?.toLowerCase() !== preview.email.toLowerCase()

  async function accept() {
    setAccepting(true)
    try {
      const workspaceId = await workspaceService.acceptInvitation(token)
      await load(user!.id)
      setActive(user!.id, workspaceId)
      toast.success(`Você entrou em “${preview!.workspace_name}”.`)
      navigate(`/workspaces/${workspaceId}`, { replace: true })
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setAccepting(false)
    }
  }

  return (
    <Card className="mx-auto max-w-md">
      <EmptyState
        icon={UserPlus}
        title={`Convite para “${preview.workspace_name}”`}
        description={`Você foi convidado como ${ROLE_LABEL[preview.role].toLowerCase()}.`}
        action={
          wrongAccount ? (
            <Alert tone="error" className="text-left">
              Este convite foi enviado para {preview.email}, mas você entrou como {user?.email}. Entre com a conta
              convidada para aceitar.
            </Alert>
          ) : (
            <Button onClick={() => void accept()} loading={accepting}>
              Aceitar convite
            </Button>
          )
        }
      />
    </Card>
  )
}
