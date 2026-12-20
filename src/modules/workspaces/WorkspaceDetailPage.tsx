import { ArrowLeft, Crown, LogOut, MailPlus, Pencil, Trash2, UserMinus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { WorkspaceIcon } from '@/components/shared/WorkspaceIcon'
import { Alert } from '@/components/ui/alert'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { NativeSelect } from '@/components/ui/select'
import { EmptyState, Skeleton } from '@/components/ui/states'
import { permissions } from '@/services/workspace/permissions'
import { workspaceService } from '@/services/workspace/workspaceService'
import { useAuthStore } from '@/stores/authStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { ROLE_LABEL, type PendingInvitation, type WorkspaceMember, type WorkspaceRole } from '@/types/workspace'
import { errorMessage } from '@/lib/utils'
import { InviteDialog } from './InviteDialog'
import { WorkspaceFormDialog } from './WorkspaceFormDialog'

type Confirm =
  | { kind: 'remove'; member: WorkspaceMember }
  | { kind: 'transfer'; member: WorkspaceMember }
  | { kind: 'delete' }
  | { kind: 'leave' }
  | { kind: 'revoke'; invitation: PendingInvitation }

const dateFmt = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })

export function WorkspaceDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const userId = useAuthStore((s) => s.user!.id)
  const { workspaces, load } = useWorkspaceStore()
  const workspace = workspaces.find((w) => w.id === id)

  const [members, setMembers] = useState<WorkspaceMember[] | null>(null)
  const [invitations, setInvitations] = useState<PendingInvitation[]>([])
  const [loadError, setLoadError] = useState<string | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [confirm, setConfirm] = useState<Confirm | null>(null)

  const role = workspace?.role
  const canManage = role ? permissions.canManageWorkspace(role) : false

  const [reloadKey, setReloadKey] = useState(0)
  const workspaceId = workspace?.id
  const canInvite = role ? permissions.canInvite(role) : false

  useEffect(() => {
    if (!workspaceId) return
    let cancelled = false
    Promise.all([
      workspaceService.listMembers(workspaceId),
      canInvite ? workspaceService.listInvitations(workspaceId) : Promise.resolve([]),
    ])
      .then(([m, inv]) => {
        if (cancelled) return
        setLoadError(null)
        setMembers(m)
        setInvitations(inv)
      })
      .catch((e) => !cancelled && setLoadError(errorMessage(e)))
    return () => {
      cancelled = true
    }
  }, [workspaceId, canInvite, reloadKey])

  const refresh = async () => setReloadKey((k) => k + 1)

  if (!workspace) {
    return (
      <EmptyState
        icon={Users}
        title="Workspace não encontrado"
        description="Ele pode ter sido excluído ou você não é mais membro."
        action={
          <Button asChild variant="outline">
            <Link to="/workspaces">Ver workspaces</Link>
          </Button>
        }
      />
    )
  }

  const isPersonal = workspace.type === 'personal'

  async function changeRole(member: WorkspaceMember, newRole: WorkspaceRole) {
    try {
      await workspaceService.updateMemberRole(workspace!.id, member.userId, newRole)
      toast.success('Papel atualizado.')
      await refresh()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function runConfirm() {
    if (!confirm) return
    switch (confirm.kind) {
      case 'remove':
        await workspaceService.removeMember(workspace!.id, confirm.member.userId)
        toast.success('Membro removido.')
        await refresh()
        break
      case 'transfer':
        await workspaceService.transferOwnership(workspace!.id, confirm.member.userId)
        toast.success('Propriedade transferida.')
        await load(userId)
        await refresh()
        break
      case 'revoke':
        await workspaceService.revokeInvitation(confirm.invitation.id)
        toast.success('Convite revogado.')
        await refresh()
        break
      case 'delete':
        await workspaceService.remove(workspace!.id)
        toast.success('Workspace excluído.')
        await load(userId)
        navigate('/workspaces', { replace: true })
        break
      case 'leave':
        await workspaceService.leave(workspace!.id, userId)
        toast.success('Você saiu do workspace.')
        await load(userId)
        navigate('/workspaces', { replace: true })
        break
    }
  }

  const confirmCopy: Record<Confirm['kind'], { title: string; description: string; label: string; destructive: boolean }> = {
    remove: {
      title: 'Remover membro?',
      description: 'A pessoa perderá o acesso a todo o conteúdo deste workspace.',
      label: 'Remover',
      destructive: true,
    },
    transfer: {
      title: 'Transferir propriedade?',
      description: 'A pessoa passa a ser a proprietária e você vira administrador. Só ela poderá desfazer.',
      label: 'Transferir',
      destructive: false,
    },
    revoke: { title: 'Revogar convite?', description: 'O link deixará de funcionar.', label: 'Revogar', destructive: true },
    delete: {
      title: `Excluir “${workspace.name}”?`,
      description: 'O workspace some para todos os membros. Esta ação não pode ser desfeita pelo app.',
      label: 'Excluir workspace',
      destructive: true,
    },
    leave: {
      title: 'Sair do workspace?',
      description: 'Você perderá o acesso até receber um novo convite.',
      label: 'Sair',
      destructive: true,
    },
  }

  return (
    <div className="flex flex-col gap-6">
      <Link to="/workspaces" className="inline-flex w-fit items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
        <ArrowLeft className="size-4" aria-hidden /> Workspaces
      </Link>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <WorkspaceIcon icon={workspace.icon} color={workspace.color} className="size-14 rounded-lg [&_svg]:size-6" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">{workspace.name}</h1>
          {workspace.description && <p className="text-sm text-fg-muted">{workspace.description}</p>}
          <div className="flex gap-1.5">
            <Badge tone="primary">{ROLE_LABEL[workspace.role]}</Badge>
          </div>
        </div>
        {canManage && (
          <Button variant="outline" onClick={() => setEditOpen(true)}>
            <Pencil /> Editar
          </Button>
        )}
      </header>

      {loadError && (
        <Alert tone="error">
          {loadError}{' '}
          <button className="font-medium underline" onClick={() => void refresh()}>
            Tentar novamente
          </button>
        </Alert>
      )}

      {isPersonal ? (
        <Alert tone="info">Este é o seu workspace pessoal: privado, só você tem acesso.</Alert>
      ) : (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <div>
              <CardTitle>Membros</CardTitle>
              <CardDescription>{members ? `${members.length} pessoa(s)` : 'Carregando…'}</CardDescription>
            </div>
            {permissions.canInvite(workspace.role) && (
              <Button size="sm" onClick={() => setInviteOpen(true)}>
                <MailPlus /> Convidar
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {!members ? (
              <div className="flex flex-col gap-3">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : (
              <ul className="flex flex-col divide-y divide-border">
                {members.map((m) => {
                  const isSelf = m.userId === userId
                  const manageable = permissions.canManageMember(workspace.role, m.role, isSelf)
                  return (
                    <li key={m.userId} className="flex flex-wrap items-center gap-3 py-3">
                      <Avatar name={m.fullName} src={m.avatarUrl} />
                      <div className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-sm font-medium">
                          {m.fullName} {isSelf && <span className="text-fg-muted">(você)</span>}
                        </span>
                        <span className="truncate text-xs text-fg-muted">{m.email}</span>
                      </div>
                      {manageable ? (
                        <div className="flex items-center gap-1">
                          <NativeSelect
                            aria-label={`Papel de ${m.fullName}`}
                            className="h-9 w-40"
                            value={m.role}
                            onChange={(e) => void changeRole(m, e.target.value as WorkspaceRole)}
                          >
                            {permissions.assignableRoles(workspace.role).map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABEL[r]}
                              </option>
                            ))}
                          </NativeSelect>
                          {workspace.role === 'owner' && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={`Transferir propriedade para ${m.fullName}`}
                              title="Transferir propriedade"
                              onClick={() => setConfirm({ kind: 'transfer', member: m })}
                            >
                              <Crown />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remover ${m.fullName}`}
                            title="Remover"
                            onClick={() => setConfirm({ kind: 'remove', member: m })}
                          >
                            <UserMinus />
                          </Button>
                        </div>
                      ) : (
                        <Badge>{ROLE_LABEL[m.role]}</Badge>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {!isPersonal && permissions.canInvite(workspace.role) && invitations.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Convites pendentes</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col divide-y divide-border">
              {invitations.map((inv) => (
                <li key={inv.id} className="flex items-center gap-3 py-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{inv.email}</span>
                    <span className="text-xs text-fg-muted">
                      {ROLE_LABEL[inv.role]} · expira em {dateFmt.format(new Date(inv.expiresAt))}
                    </span>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setConfirm({ kind: 'revoke', invitation: inv })}>
                    Revogar
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {!isPersonal && (
        <Card className="border-danger/40">
          <CardHeader>
            <CardTitle>Zona de atenção</CardTitle>
            <CardDescription>
              {workspace.role === 'owner'
                ? 'Para sair, transfira a propriedade antes. Excluir remove o acesso de todos.'
                : 'Sair remove seu acesso a este workspace.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {workspace.role === 'owner' ? (
              <Button variant="danger" onClick={() => setConfirm({ kind: 'delete' })}>
                <Trash2 /> Excluir workspace
              </Button>
            ) : (
              <Button variant="outline" onClick={() => setConfirm({ kind: 'leave' })}>
                <LogOut /> Sair do workspace
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      <WorkspaceFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        title="Editar workspace"
        submitLabel="Salvar"
        lockType={isPersonal}
        initial={{
          name: workspace.name,
          description: workspace.description ?? '',
          type: isPersonal ? 'professional' : (workspace.type as 'professional' | 'shared'),
          color: workspace.color,
          icon: workspace.icon || 'folder',
        }}
        onSubmit={async (values) => {
          const { type, ...rest } = values
          await workspaceService.update(workspace.id, isPersonal ? rest : { ...rest, type })
          await load(userId)
          toast.success('Workspace atualizado.')
        }}
      />

      <InviteDialog
        open={inviteOpen}
        onOpenChange={setInviteOpen}
        workspaceId={workspace.id}
        actorRole={workspace.role}
        onInvited={() => void refresh()}
      />

      {confirm && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setConfirm(null)}
          title={confirmCopy[confirm.kind].title}
          description={confirmCopy[confirm.kind].description}
          confirmLabel={confirmCopy[confirm.kind].label}
          destructive={confirmCopy[confirm.kind].destructive}
          onConfirm={runConfirm}
        />
      )}
    </div>
  )
}
