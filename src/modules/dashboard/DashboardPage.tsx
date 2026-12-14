import { useState } from 'react'
import { CalendarDays, CheckSquare, Cloud, Users } from 'lucide-react'
import { Link } from 'react-router'
import { useSyncLabel } from '@/components/navigation/useSyncLabel'
import { WorkspaceIcon } from '@/components/shared/WorkspaceIcon'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuthStore } from '@/stores/authStore'
import { useActiveWorkspace, useWorkspaceStore } from '@/stores/workspaceStore'
import { ROLE_LABEL } from '@/types/workspace'
import { greeting, longDate } from './greeting'

export function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const active = useActiveWorkspace()
  const workspaceCount = useWorkspaceStore((s) => s.workspaces.length)
  const sync = useSyncLabel()
  const firstName = ((user?.user_metadata?.full_name as string | undefined) ?? '').split(' ')[0]
  const [now] = useState(() => new Date())

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-1">
        <p className="text-sm font-medium capitalize text-fg-muted">{longDate(now)}</p>
        <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">
          {greeting(now)}
          {firstName ? `, ${firstName}` : ''}
        </h1>
      </header>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {active && (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-3">
                <WorkspaceIcon icon={active.icon} color={active.color} className="size-10" />
                <div className="min-w-0">
                  <CardTitle className="truncate">{active.name}</CardTitle>
                  <CardDescription>Workspace ativo</CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <Badge tone="primary">{ROLE_LABEL[active.role]}</Badge>
              <Link to={`/workspaces/${active.id}`} className="text-sm font-medium text-primary hover:underline">
                Gerenciar
              </Link>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-md bg-misty-blue/50">
                <Cloud className="size-5 text-fg" aria-hidden />
              </span>
              <div>
                <CardTitle>Sincronização</CardTitle>
                <CardDescription>{sync.label}</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-fg-muted">
              Seus dados ficam salvos neste dispositivo e são enviados ao servidor quando houver conexão.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-md bg-oat-beige/60">
                <Users className="size-5 text-fg" aria-hidden />
              </span>
              <div>
                <CardTitle>Workspaces</CardTitle>
                <CardDescription>
                  {workspaceCount} {workspaceCount === 1 ? 'workspace' : 'workspaces'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <Link to="/workspaces" className="text-sm font-medium text-primary hover:underline">
              Ver todos e convidar pessoas
            </Link>
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="em-breve" className="flex flex-col gap-3">
        <h2 id="em-breve" className="text-sm font-semibold text-fg-muted">
          Próximas funcionalidades
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Card className="border-dashed shadow-none">
            <CardHeader>
              <div className="flex items-center gap-3">
                <CalendarDays className="size-5 text-primary" aria-hidden />
                <CardTitle>Agenda do dia e próximos compromissos</CardTitle>
              </div>
              <CardDescription>Chega na Etapa 3, junto com o calendário e os eventos.</CardDescription>
            </CardHeader>
          </Card>
          <Card className="border-dashed shadow-none">
            <CardHeader>
              <div className="flex items-center gap-3">
                <CheckSquare className="size-5 text-primary" aria-hidden />
                <CardTitle>Tarefas pendentes e lembretes</CardTitle>
              </div>
              <CardDescription>Chega na Etapa 3, com o módulo de tarefas.</CardDescription>
            </CardHeader>
          </Card>
        </div>
      </section>
    </div>
  )
}
