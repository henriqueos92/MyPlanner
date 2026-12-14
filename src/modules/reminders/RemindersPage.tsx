import { Bell, BellRing, Check, Clock, Plus, Repeat, RotateCcw } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/shared/PageHeader'
import { Alert } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Segmented } from '@/components/ui/segmented'
import { EmptyState } from '@/components/ui/states'
import { useEvents, useReminders, useTasks } from '@/hooks/usePlannerData'
import type { ReminderRow } from '@/infrastructure/supabase/database.types'
import { usePendingIds } from '@/modules/calendar/hooks'
import { describeRecurrence, rruleToSpec } from '@/modules/calendar/lib/recurrence'
import { deviceTimeZone } from '@/modules/calendar/lib/time'
import { notificationSupport, requestNotificationPermission, type NotificationSupport } from '@/services/reminders/alerts'
import { reminderService, SNOOZE_OPTIONS } from '@/services/reminders/reminderService'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { useNow } from '@/hooks/useNow'
import { cn, errorMessage } from '@/lib/utils'
import { ReminderFormDialog } from './ReminderFormDialog'

type Tab = 'upcoming' | 'overdue' | 'done'

const fmt = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function RemindersPage() {
  const workspace = useActiveWorkspace()
  const reminders = useReminders(workspace?.id)
  const events = useEvents(workspace?.id)
  const tasks = useTasks(workspace?.id)
  const pendingIds = usePendingIds()
  const [tab, setTab] = useState<Tab>('upcoming')
  const [editing, setEditing] = useState<ReminderRow | null>(null)
  const [params, setParams] = useSearchParams()
  const [formOpen, setFormOpen] = useState(params.get('novo') === '1')
  const [toDelete, setToDelete] = useState<ReminderRow | null>(null)
  const [permission, setPermission] = useState<NotificationSupport>(notificationSupport)

  const now = useNow(30_000).getTime()
  const groups = useMemo(() => {
    const open = reminders.filter((r) => !r.completed_at)
    return {
      upcoming: open.filter((r) => new Date(r.remind_at).getTime() >= now).sort((a, b) => a.remind_at.localeCompare(b.remind_at)),
      overdue: open.filter((r) => new Date(r.remind_at).getTime() < now).sort((a, b) => b.remind_at.localeCompare(a.remind_at)),
      done: reminders.filter((r) => r.completed_at).sort((a, b) => (b.completed_at ?? '').localeCompare(a.completed_at ?? '')),
    }
  }, [reminders, now])

  if (!workspace) return null
  const list = groups[tab]
  const eventMap = new Map(events.map((e) => [e.id, e]))
  const taskMap = new Map(tasks.map((t) => [t.id, t]))

  const act = (p: Promise<unknown>) => p.catch((e) => toast.error(errorMessage(e)))

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Lembretes"
        description="Seus lembretes são pessoais: outros membros do workspace não os veem."
        actions={
          <Button
            onClick={() => {
              setEditing(null)
              setFormOpen(true)
            }}
          >
            <Plus /> Novo lembrete
          </Button>
        }
      />

      {permission === 'default' && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Ative as notificações para ser avisado mesmo com o app em segundo plano.</span>
            <Button size="sm" variant="outline" onClick={() => void requestNotificationPermission().then(setPermission)}>
              <BellRing /> Ativar notificações
            </Button>
          </div>
        </Alert>
      )}
      {permission === 'unsupported' && (
        <Alert tone="info">
          Este navegador não oferece notificações. No iPad/iPhone, instale o app na Tela de Início (iPadOS 16.4+). Os
          lembretes sempre aparecem aqui dentro enquanto o app estiver aberto.
        </Alert>
      )}
      {permission === 'denied' && (
        <Alert tone="info">Notificações bloqueadas nos ajustes do sistema. Os lembretes continuam aparecendo dentro do app.</Alert>
      )}

      <Segmented
        label="Filtrar lembretes"
        value={tab}
        onChange={setTab}
        className="w-full sm:w-auto"
        options={[
          { value: 'upcoming', label: `Próximos (${groups.upcoming.length})` },
          { value: 'overdue', label: `Atrasados (${groups.overdue.length})` },
          { value: 'done', label: 'Concluídos' },
        ]}
      />

      <Card>
        {list.length === 0 ? (
          <EmptyState
            icon={Bell}
            title={tab === 'overdue' ? 'Nada atrasado' : tab === 'done' ? 'Nenhum lembrete concluído' : 'Nenhum lembrete agendado'}
            description={tab === 'upcoming' ? 'Crie lembretes para contas, documentos, aniversários e o que mais precisar.' : 'Tudo em dia por aqui.'}
          />
        ) : (
          <ul className="divide-y divide-border">
            {list.map((r) => {
              const linked = r.event_id ? eventMap.get(r.event_id) : r.task_id ? taskMap.get(r.task_id) : undefined
              return (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 flex-col gap-0.5 py-1.5 text-left"
                    onClick={() => {
                      setEditing(r)
                      setFormOpen(true)
                    }}
                  >
                    <span className={cn('text-sm font-medium', r.completed_at && 'text-fg-muted line-through')}>{r.title}</span>
                    <span className={cn('flex flex-wrap items-center gap-1.5 text-xs text-fg-muted', tab === 'overdue' && 'text-danger-strong')}>
                      <Clock className="size-3.5" aria-hidden /> {fmt.format(new Date(r.remind_at))}
                      {r.recurrence_rule && (
                        <>
                          · <Repeat className="size-3.5" aria-hidden /> {describeRecurrence(rruleToSpec(r.recurrence_rule))}
                        </>
                      )}
                      {linked && <> · {linked.title}</>}
                      {pendingIds.has(r.id) && <> · aguardando sincronização</>}
                    </span>
                  </button>
                  {r.completed_at ? (
                    <Button variant="ghost" size="icon-sm" aria-label={`Reabrir ${r.title}`} onClick={() => act(reminderService.reopen(r))}>
                      <RotateCcw />
                    </Button>
                  ) : (
                    <>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Adiar ${r.title}`}>
                            <Clock />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {SNOOZE_OPTIONS.map((o) => (
                            <DropdownMenuItem key={o.minutes} onSelect={() => act(reminderService.snooze(r, o.minutes))}>
                              Adiar {o.label.toLowerCase()}
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuContent>
                      </DropdownMenu>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Concluir ${r.title}`}
                        onClick={() => act(reminderService.complete(r, deviceTimeZone()))}
                      >
                        <Check />
                      </Button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>

      {formOpen && (
        <ReminderFormDialog
          open
          onOpenChange={(o) => {
            setFormOpen(o)
            if (!o) {
              setEditing(null)
              if (params.has('novo')) setParams({}, { replace: true })
            }
          }}
          reminder={editing}
          events={events}
          tasks={tasks}
          onSubmit={async (input) => {
            if (editing) await reminderService.update(editing.id, input)
            else await reminderService.create(workspace.id, input)
            toast.success(editing ? 'Lembrete atualizado.' : 'Lembrete criado.')
          }}
          onDelete={
            editing
              ? () => {
                  setToDelete(editing)
                  setFormOpen(false)
                }
              : undefined
          }
        />
      )}
      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Excluir lembrete?"
        description={toDelete ? `“${toDelete.title}” será removido de todos os seus dispositivos.` : ''}
        confirmLabel="Excluir"
        destructive
        onConfirm={async () => {
          if (toDelete) await reminderService.remove(toDelete.id)
          setEditing(null)
          toast.success('Lembrete excluído.')
        }}
      />
    </div>
  )
}
