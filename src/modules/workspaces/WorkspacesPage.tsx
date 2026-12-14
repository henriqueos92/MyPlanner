import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { WorkspaceIcon } from '@/components/shared/WorkspaceIcon'
import { Alert } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { workspaceService } from '@/services/workspace/workspaceService'
import { useAuthStore } from '@/stores/authStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { ROLE_LABEL } from '@/types/workspace'
import { WorkspaceFormDialog } from './WorkspaceFormDialog'

const TYPE_LABEL = { personal: 'Pessoal', professional: 'Profissional', shared: 'Compartilhado' } as const

export function WorkspacesPage() {
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const userId = useAuthStore((s) => s.user!.id)
  const { workspaces, activeId, fromCache, load, setActive } = useWorkspaceStore()
  const [createOpen, setCreateOpen] = useState(params.get('novo') === '1')

  function handleOpenChange(open: boolean) {
    setCreateOpen(open)
    if (!open && params.has('novo')) setParams({}, { replace: true })
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Workspaces"
        description="Separe sua vida pessoal, seu trabalho e os espaços que você compartilha."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus /> Novo workspace
          </Button>
        }
      />
      {fromCache && <Alert tone="info">Exibindo dados salvos neste dispositivo. Conecte-se para atualizar.</Alert>}
      <ul className="grid gap-3 md:grid-cols-2">
        {workspaces.map((w) => (
          <li key={w.id}>
            <Card className="flex items-center gap-4 p-4">
              <WorkspaceIcon icon={w.icon} color={w.color} className="size-11" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link to={`/workspaces/${w.id}`} className="truncate font-medium hover:underline">
                  {w.name}
                </Link>
                <div className="flex flex-wrap gap-1.5">
                  <Badge>{TYPE_LABEL[w.type]}</Badge>
                  <Badge tone="primary">{ROLE_LABEL[w.role]}</Badge>
                </div>
              </div>
              {w.id === activeId ? (
                <Badge tone="accent">Ativo</Badge>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setActive(userId, w.id)}>
                  Usar
                </Button>
              )}
            </Card>
          </li>
        ))}
      </ul>

      <WorkspaceFormDialog
        open={createOpen}
        onOpenChange={handleOpenChange}
        title="Novo workspace"
        submitLabel="Criar workspace"
        onSubmit={async (values) => {
          const id = await workspaceService.create(values)
          await load(userId)
          setActive(userId, id)
          toast.success('Workspace criado.')
          navigate(`/workspaces/${id}`)
        }}
      />
    </div>
  )
}
