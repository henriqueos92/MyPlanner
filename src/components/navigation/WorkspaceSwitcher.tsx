import { Check, ChevronsUpDown, Plus, Settings2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { WorkspaceIcon } from '@/components/shared/WorkspaceIcon'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useAuthStore } from '@/stores/authStore'
import { useActiveWorkspace, useWorkspaceStore } from '@/stores/workspaceStore'
import { ROLE_LABEL } from '@/types/workspace'
import { cn } from '@/lib/utils'

export function WorkspaceSwitcher({ collapsed = false }: { collapsed?: boolean }) {
  const navigate = useNavigate()
  const userId = useAuthStore((s) => s.user?.id)
  const workspaces = useWorkspaceStore((s) => s.workspaces)
  const setActive = useWorkspaceStore((s) => s.setActive)
  const active = useActiveWorkspace()

  if (!active || !userId) return null

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex min-h-11 w-full items-center gap-2.5 rounded-md text-left outline-none transition-colors hover:bg-surface-secondary data-[state=open]:bg-surface-secondary',
          collapsed ? 'justify-center p-1.5' : 'px-2 py-1.5',
        )}
        aria-label={collapsed ? `${active.name}: trocar workspace` : undefined}
      >
        <WorkspaceIcon icon={active.icon} color={active.color} />
        {!collapsed && (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{active.name}</span>
              <span className="truncate text-xs text-fg-muted">{ROLE_LABEL[active.role]}</span>
            </span>
            <ChevronsUpDown className="size-4 text-fg-muted" aria-hidden />
            <span className="sr-only">Trocar workspace</span>
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        {workspaces.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => setActive(userId, w.id)}>
            <WorkspaceIcon icon={w.icon} color={w.color} className="size-6 [&_svg]:size-3.5" />
            <span className="flex-1 truncate">{w.name}</span>
            {w.id === active.id && <Check className="!text-primary" aria-label="Ativo" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/workspaces?novo=1')}>
          <Plus /> Novo workspace
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate(`/workspaces/${active.id}`)}>
          <Settings2 /> Gerenciar “{active.name}”
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
