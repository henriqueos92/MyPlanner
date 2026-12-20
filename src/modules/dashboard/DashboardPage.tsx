import { addDays, format, isToday, startOfDay } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { AlertCircle, Bell, CalendarDays, CalendarPlus, CheckSquare, Cloud, ListPlus, Plus, RefreshCw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { useSyncLabel } from '@/components/navigation/useSyncLabel'
import { WorkspaceIcon } from '@/components/shared/WorkspaceIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { useCategories, useEvents, useReminders, useTasks } from '@/hooks/usePlannerData'
import { useCategoryMap } from '@/modules/calendar/hooks'
import { eventColor } from '@/modules/calendar/lib/colors'
import { externalOf, type CalendarEvent } from '@/modules/calendar/lib/sources'
import { useCalendarSources } from '@/hooks/useCalendarSources'
import { expandOccurrences, occurrencesOnDay } from '@/modules/calendar/lib/occurrences'
import { dateKey, formatTime } from '@/modules/calendar/lib/time'
import { isDueToday, isOpen, isOverdue, sortTasks } from '@/services/tasks/taskRules'
import { taskService } from '@/services/tasks/taskService'
import { outlookService } from '@/services/outlook/outlookService'
import { permissions } from '@/services/workspace/permissions'
import { useAuthStore } from '@/stores/authStore'
import { isCategoryVisible, useCalendarPrefs } from '@/stores/calendarPrefsStore'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { ROLE_LABEL } from '@/types/workspace'
import { cn, errorMessage } from '@/lib/utils'
import { greeting, longDate } from './greeting'

export function DashboardPage() {
  const user = useAuthStore((s) => s.user)
  const workspace = useActiveWorkspace()
  const prefs = useCalendarPrefs()
  const events = useEvents(workspace?.id)
  const tasks = useTasks(workspace?.id)
  const reminders = useReminders(workspace?.id)
  const categories = useCategories(workspace?.id)
  const categoryMap = useCategoryMap(categories)
  const sync = useSyncLabel()
  const sourcesData = useCalendarSources(workspace?.name ?? '')
  const [now] = useState(() => new Date())
  const firstName = ((user?.user_metadata?.full_name as string | undefined) ?? '').split(' ')[0]
  const canEdit = workspace ? permissions.canEditContent(workspace.role) : false

  const today = startOfDay(now)
  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(today, i)), [today])

  const occurrences = useMemo(
    () =>
      expandOccurrences(
        [...(sourcesData.plannerVisible ? events : []), ...sourcesData.externalEvents] as CalendarEvent[],
        today,
        addDays(today, 7),
      ).filter((o) => externalOf(o) || isCategoryVisible(prefs, o.event.category_id)),
    [events, today, prefs, sourcesData],
  )
  const todayItems = occurrencesOnDay(occurrences, today).filter((o) => o.allDay || o.end > now)
  const upcoming = occurrences.filter((o) => o.start >= addDays(today, 1)).slice(0, 5)

  const openTasks = tasks.filter(isOpen)
  const overdue = sortTasks(openTasks.filter((t) => isOverdue(t, now)), 'due')
  const dueToday = sortTasks(openTasks.filter((t) => isDueToday(t, now) && !isOverdue(t, now)), 'priority')
  const pendingList = [...overdue, ...dueToday, ...sortTasks(openTasks.filter((t) => !t.due_date || t.due_date > dateKey(now)), 'due')].slice(0, 6)

  const openReminders = reminders.filter((r) => !r.completed_at)
  const lateReminders = openReminders.filter((r) => new Date(r.remind_at) < now)
  const nextReminders = openReminders
    .filter((r) => new Date(r.remind_at) >= now && new Date(r.remind_at) < addDays(now, 2))
    .sort((a, b) => a.remind_at.localeCompare(b.remind_at))
    .slice(0, 4)

  if (!workspace) return null

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-sm font-medium text-fg-muted">{longDate(now)}</p>
          <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">
            {greeting(now)}
            {firstName ? `, ${firstName}` : ''}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <>
              <Button asChild>
                <Link to="/agenda?novo=1">
                  <CalendarPlus /> Evento
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link to="/tarefas?nova=1">
                  <ListPlus /> Tarefa
                </Link>
              </Button>
            </>
          )}
          <Button asChild variant="outline">
            <Link to="/lembretes?novo=1">
              <Bell /> Lembrete
            </Link>
          </Button>
        </div>
      </header>

      {(overdue.length > 0 || lateReminders.length > 0) && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm">
          <AlertCircle className="size-4 text-danger-strong" aria-hidden />
          {overdue.length > 0 && (
            <Link to="/tarefas" className="font-medium hover:underline">
              {overdue.length} {overdue.length === 1 ? 'tarefa atrasada' : 'tarefas atrasadas'}
            </Link>
          )}
          {lateReminders.length > 0 && (
            <Link to="/lembretes" className="font-medium hover:underline">
              {lateReminders.length} {lateReminders.length === 1 ? 'lembrete pendente' : 'lembretes pendentes'}
            </Link>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Agenda do dia */}
        <Card className="lg:col-span-3">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="size-4 text-primary" aria-hidden /> Hoje
            </CardTitle>
            <Link to="/agenda" className="text-sm font-medium text-primary hover:underline">
              Abrir agenda
            </Link>
          </CardHeader>
          <CardContent>
            {todayItems.length === 0 ? (
              <p className="py-6 text-center text-sm text-fg-muted">Nenhum compromisso restante para hoje.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {todayItems.map((o) => (
                  <li key={o.key} className="flex items-center gap-3 rounded-md bg-surface-secondary/60 px-3 py-2">
                    <span className="h-9 w-1 shrink-0 rounded-full" style={{ backgroundColor: eventColor(o.event, categoryMap) }} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{o.event.title}</p>
                      <p className="truncate text-xs text-fg-muted">
                        {o.allDay ? 'Dia inteiro' : `${formatTime(o.start)} – ${formatTime(o.end)}`}
                        {` · ${externalOf(o)?.source.label ?? 'My Planner'}`}
                        {o.event.location && ` · ${o.event.location}`}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {upcoming.length > 0 && (
              <>
                <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wide text-fg-muted">Próximos compromissos</h3>
                <ul className="flex flex-col gap-1.5">
                  {upcoming.map((o) => (
                    <li key={o.key} className="flex items-center gap-2 text-sm">
                      <span className="size-2 rounded-full" style={{ backgroundColor: eventColor(o.event, categoryMap) }} aria-hidden />
                      <span className="w-28 shrink-0 text-xs text-fg-muted first-letter:uppercase">
                        {format(o.start, 'EEE, d MMM', { locale: ptBR })}
                        {!o.allDay && ` ${formatTime(o.start)}`}
                      </span>
                      <span className="truncate">{o.event.title}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardContent>
        </Card>

        {/* Tarefas */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <CheckSquare className="size-4 text-primary" aria-hidden /> Tarefas pendentes
            </CardTitle>
            <Badge>{openTasks.length}</Badge>
          </CardHeader>
          <CardContent>
            {pendingList.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-6 text-center">
                <p className="text-sm text-fg-muted">Nenhuma tarefa pendente.</p>
                {canEdit && (
                  <Button asChild size="sm" variant="outline">
                    <Link to="/tarefas?nova=1">
                      <Plus /> Criar tarefa
                    </Link>
                  </Button>
                )}
              </div>
            ) : (
              <ul className="-ml-3 flex flex-col">
                {pendingList.map((t) => (
                  <li key={t.id} className="flex items-center">
                    <Checkbox
                      checked={false}
                      disabled={!canEdit}
                      aria-label={`Concluir ${t.title}`}
                      onChange={() => void taskService.toggleDone(t).catch((e) => toast.error(errorMessage(e)))}
                    />
                    <Link to={`/tarefas?abrir=${t.id}`} className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{t.title}</span>
                      {t.due_date && (
                        <span className={cn('text-xs text-fg-muted', isOverdue(t, now) && 'font-medium text-danger-strong')}>
                          {isOverdue(t, now) ? 'Atrasada' : isDueToday(t, now) ? 'Vence hoje' : `Vence ${t.due_date.split('-').reverse().slice(0, 2).join('/')}`}
                        </span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {/* Resumo da semana */}
        <Card className="md:col-span-2 lg:col-span-1">
          <CardHeader>
            <CardTitle>Resumo da semana</CardTitle>
          </CardHeader>
          <CardContent>
            <ol className="grid grid-cols-7 gap-1.5">
              {weekDays.map((d) => {
                const count = occurrencesOnDay(occurrences, d).length
                const taskCount = openTasks.filter((t) => t.due_date === dateKey(d)).length
                return (
                  <li key={d.toISOString()} className={cn('flex flex-col items-center gap-1 rounded-md py-2', isToday(d) && 'bg-primary-soft/30')}>
                    <span className={cn('text-[11px] uppercase', isToday(d) ? 'text-fg' : 'text-fg-muted')}>{format(d, 'EEEEEE', { locale: ptBR })}</span>
                    <span className="text-sm font-semibold">{format(d, 'd')}</span>
                    <span className={cn('text-[11px]', isToday(d) ? 'text-fg' : 'text-fg-muted')} aria-label={`${count} eventos, ${taskCount} tarefas`}>
                      {count}·{taskCount}
                    </span>
                  </li>
                )
              })}
            </ol>
            <p className="mt-2 text-xs text-fg-muted">Eventos · tarefas com prazo em cada dia.</p>
          </CardContent>
        </Card>

        {/* Lembretes */}
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Bell className="size-4 text-primary" aria-hidden /> Lembretes
            </CardTitle>
            <Link to="/lembretes" className="text-sm font-medium text-primary hover:underline">
              Ver todos
            </Link>
          </CardHeader>
          <CardContent>
            {nextReminders.length === 0 ? (
              <p className="py-4 text-sm text-fg-muted">Nada nas próximas 48 horas.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {nextReminders.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate">{r.title}</span>
                    <span className="shrink-0 text-xs text-fg-muted first-letter:uppercase">
                      {format(new Date(r.remind_at), "EEE HH:mm", { locale: ptBR })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Workspace, sincronização e calendários */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <WorkspaceIcon icon={workspace.icon} color={workspace.color} className="size-10" />
              <div className="min-w-0">
                <CardTitle className="truncate">{workspace.name}</CardTitle>
                <p className="text-xs text-fg-muted">{ROLE_LABEL[workspace.role]}</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <p className="flex items-center gap-2">
              <Cloud className="size-4 text-fg-muted" aria-hidden /> {sync.label}
            </p>
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-fg-muted">Calendários conectados</p>
                {sourcesData.accounts.length > 0 && <SyncCalendarsButton accounts={sourcesData.accounts} />}
              </div>
              <ul className="flex flex-col gap-1">
                {sourcesData.sources.map((s) => (
                  <li key={s.id} className="flex items-center gap-2">
                    <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
                    <span className="truncate">
                      {s.label}
                      {s.kind === 'outlook' && <span className="text-fg-muted"> · {s.sublabel}</span>}
                    </span>
                    {s.account?.status === 'needs_reauth' && <span className="text-xs text-danger-strong">reconectar</span>}
                  </li>
                ))}
              </ul>
              <Link to="/configuracoes/contas" className="mt-1 inline-block text-xs font-medium text-primary hover:underline">
                {sourcesData.accounts.length ? 'Gerenciar contas' : 'Conectar Outlook'}
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

/** Atualiza agora os calendários conectados (Outlook por login ou por link .ics). */
function SyncCalendarsButton({ accounts }: { accounts: { last_synced_at: string | null }[] }) {
  const [syncing, setSyncing] = useState(false)
  const last = accounts.reduce<string | null>((max, a) => (a.last_synced_at && (!max || a.last_synced_at > max) ? a.last_synced_at : max), null)

  async function run() {
    setSyncing(true)
    try {
      const results = await outlookService.syncNow()
      const failed = results.filter((r) => !r.ok)
      if (failed.length) toast.error(failed[0].error ?? 'Não foi possível atualizar uma das agendas.')
      else toast.success('Calendários atualizados.')
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      {last && <span className="text-[11px] text-fg-muted">{format(new Date(last), 'HH:mm')}</span>}
      <Button
        variant="ghost"
        size="sm"
        onClick={() => void run()}
        disabled={syncing}
        aria-label="Sincronizar calendários conectados"
        title={last ? `Última atualização: ${format(new Date(last), "d 'de' MMM, HH:mm", { locale: ptBR })}` : undefined}
        className="h-8 gap-1.5 px-2 text-xs"
      >
        <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} aria-hidden />
        {syncing ? 'Atualizando…' : 'Sincronizar'}
      </Button>
    </span>
  )
}
