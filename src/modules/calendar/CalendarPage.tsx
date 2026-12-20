import { addHours } from 'date-fns'
import { ChevronLeft, ChevronRight, NotebookPen, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useCategories, useEvents, useTasks } from '@/hooks/usePlannerData'
import { useCalendarSources } from '@/hooks/useCalendarSources'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { toOutlookInput } from '@/services/calendar/outlookInput'
import { outlookService } from '@/services/outlook/outlookService'
import { useProfileTimezone } from '@/hooks/useProfileTimezone'
import { CategoryManagerDialog } from '@/modules/categories/CategoryManagerDialog'
import { eventService, type EditScope, type EventInput } from '@/services/calendar/eventService'
import { permissions } from '@/services/workspace/permissions'
import { isCategoryVisible, useCalendarPrefs, type CalendarView } from '@/stores/calendarPrefsStore'
import { DATE_PARAM, parseDateParam, parseView, VIEW_PARAM } from './lib/agendaUrl'
import { YearView } from './components/YearView'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { errorMessage } from '@/lib/utils'
import { journalService } from '@/services/notebooks/journalService'
import { CalendarFilters } from './components/CalendarFilters'
import { EventDetailsDialog } from './components/EventDetailsDialog'
import { EventFormDialog, type DestinationOption, type EventFormInitial } from './components/EventFormDialog'
import { ListView } from './components/ListView'
import { MonthView } from './components/MonthView'
import { ScopeDialog } from './components/ScopeDialog'
import { TimeGridView } from './components/TimeGridView'
import { useCategoryMap, usePendingIds } from './hooks'
import { expandOccurrences, type Occurrence } from './lib/occurrences'
import { shiftCursor, viewRange, viewTitle } from './lib/range'
import { initialFromEvent } from './lib/formInitial'
import { externalOf, PLANNER_SOURCE_ID, type CalendarEvent } from './lib/sources'
import { dateKey, deviceTimeZone, timeKey } from './lib/time'

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'day', label: 'Dia' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mês' },
  { value: 'year', label: 'Ano' },
  { value: 'list', label: 'Lista' },
]

type FormState =
  | { mode: 'create'; initial: EventFormInitial }
  | { mode: 'edit'; occurrence: Occurrence; scope: EditScope; initial: EventFormInitial }

export function CalendarPage() {
  const workspace = useActiveWorkspace()
  const prefs = useCalendarPrefs()
  const timezone = useProfileTimezone()
  const events = useEvents(workspace?.id)
  const tasks = useTasks(workspace?.id)
  const categories = useCategories(workspace?.id)
  const categoryMap = useCategoryMap(categories)
  const pendingIds = usePendingIds()
  const sourcesData = useCalendarSources(workspace?.name ?? '')
  const [confirmExternalDelete, setConfirmExternalDelete] = useState<{ occurrence: Occurrence; scope: 'this' | 'series' } | null>(null)

  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Occurrence | null>(null)
  const [scopeFor, setScopeFor] = useState<{ action: 'edit' | 'delete'; occurrence: Occurrence } | null>(null)
  const [params, setParams] = useSearchParams()
  // Data e visão vêm do endereço (/agenda?visao=month&data=2026-03-01): as abas de ano/mês
  // do planner apontam para cá, e voltar/avançar no navegador funciona.
  const dateParam = params.get(DATE_PARAM)
  const cursor = useMemo(() => parseDateParam(dateParam) ?? new Date(), [dateParam])
  const view: CalendarView = parseView(params.get(VIEW_PARAM)) ?? prefs.view
  const go = (nextView: CalendarView, date: Date) => {
    setParams(
      (p) => {
        p.set(VIEW_PARAM, nextView)
        p.set(DATE_PARAM, dateKey(date))
        return p
      },
      { replace: true },
    )
    if (nextView !== prefs.view && nextView !== 'year') prefs.set({ view: nextView })
  }
  const setCursor = (date: Date) => go(view, date)
  const navigate = useNavigate()
  const [form, setForm] = useState<FormState | null>(() => {
    if (params.get('novo') !== '1') return null
    const start = new Date()
    start.setHours(start.getHours() + 1, 0, 0, 0)
    const end = addHours(start, 1)
    return {
      mode: 'create',
      initial: { allDay: false, startDate: dateKey(start), startTime: timeKey(start), endDate: dateKey(end), endTime: timeKey(end), timezone: deviceTimeZone() },
    }
  })
  const [categoriesOpen, setCategoriesOpen] = useState(false)

  const canEdit = workspace ? permissions.canEditContent(workspace.role) : false
  const range = useMemo(() => viewRange(view, cursor, prefs.weekStartsOn), [view, cursor, prefs.weekStartsOn])

  const occurrences = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('pt-BR')
    // My Planner (se a origem estiver visível) + eventos do Outlook das origens visíveis.
    const all: CalendarEvent[] = [...(sourcesData.plannerVisible ? events : []), ...sourcesData.externalEvents]
    return expandOccurrences(all, range.start, range.end).filter(
      (o) =>
        (externalOf(o) || isCategoryVisible(prefs, o.event.category_id)) &&
        (!q || `${o.event.title} ${o.event.location} ${o.event.description}`.toLocaleLowerCase('pt-BR').includes(q)),
    )
  }, [events, range, prefs, search, sourcesData])

  const visibleTasks = useMemo(
    () =>
      prefs.showTasks
        ? tasks.filter(
            (t) =>
              t.due_date &&
              (t.status === 'todo' || t.status === 'in_progress') &&
              isCategoryVisible(prefs, t.category_id) &&
              (!search.trim() || t.title.toLocaleLowerCase('pt-BR').includes(search.trim().toLocaleLowerCase('pt-BR'))),
          )
        : [],
    [tasks, prefs, search],
  )

  // Limpa o parâmetro ?novo=1 (o formulário já foi aberto na inicialização do estado).
  useEffect(() => {
    if (params.has('novo'))
      setParams(
        (p) => {
          p.delete('novo')
          return p
        },
        { replace: true },
      )
  }, [params, setParams])

  if (!workspace) return null

  /** Abre a página do dia (escrita à mão, texto e imagens) no Diário do workspace. */
  async function openDayPage() {
    if (!workspace) return
    try {
      const target = await journalService.openDay(workspace.id, dateKey(cursor), canEdit)
      if (!target) {
        toast.info('Ainda não há página para este dia, e você tem acesso somente de leitura neste workspace.')
        return
      }
      navigate(`/cadernos/${target.notebookId}?pagina=${target.pageId}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  function openCreate(start: Date, allDay: boolean) {
    const end = addHours(start, 1)
    setForm({
      mode: 'create',
      initial: {
        allDay,
        startDate: dateKey(start),
        startTime: timeKey(start),
        endDate: dateKey(end),
        endTime: timeKey(end),
        timezone,
      },
    })
  }

  function requestEdit(o: Occurrence) {
    setSelected(null)
    const external = externalOf(o)
    if (external) {
      if (external.row.series_master_id) setScopeFor({ action: 'edit', occurrence: o })
      else setForm({ mode: 'edit', occurrence: o, scope: 'all', initial: initialFromEvent(o.event, o, 'all') })
      return
    }
    if (o.event.recurrence_rule) setScopeFor({ action: 'edit', occurrence: o })
    else setForm({ mode: 'edit', occurrence: o, scope: 'all', initial: initialFromEvent(o.event, o, 'all') })
  }

  function requestDelete(o: Occurrence) {
    setSelected(null)
    const external = externalOf(o)
    if (external) {
      if (external.row.series_master_id) setScopeFor({ action: 'delete', occurrence: o })
      else setConfirmExternalDelete({ occurrence: o, scope: 'this' })
      return
    }
    if (o.event.recurrence_rule || o.event.recurrence_parent_id) setScopeFor({ action: 'delete', occurrence: o })
    else void runDelete(o, 'all')
  }

  async function runDelete(o: Occurrence, scope: EditScope) {
    try {
      await eventService.remove(o, scope, events)
      toast.success('Evento excluído.')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function submitForm(input: EventInput, destinationId: string) {
    if (!form) return
    if (form.mode === 'create') {
      if (destinationId === PLANNER_SOURCE_ID) {
        await eventService.create(workspace!.id, input)
        toast.success('Evento criado.')
      } else {
        const source = sourcesData.sourceById.get(destinationId)
        if (!source?.calendar || !source.canEdit) throw new Error('Este calendário não permite criar eventos.')
        await outlookService.createEvent(source.calendar, toOutlookInput(input))
        toast.success(`Evento criado em ${source.label}. Será enviado ao Outlook ao sincronizar.`)
      }
      return
    }
    const external = externalOf(form.occurrence)
    if (external) {
      await outlookService.updateEvent(external.row, toOutlookInput(input), form.scope === 'all' && external.row.series_master_id ? 'series' : 'this')
      toast.success('Alteração enviada ao Outlook.')
    } else {
      await eventService.update(form.occurrence, input, form.scope)
      toast.success('Evento atualizado.')
    }
  }

  async function handleMove(o: Occurrence, newStart: Date) {
    try {
      const external = externalOf(o)
      if (external) {
        if (!external.source.canEdit) throw new Error('Este evento do Outlook é somente leitura.')
        const duration = o.end.getTime() - o.start.getTime()
        const row = external.row
        await outlookService.updateEvent(
          row,
          {
            title: row.title,
            description: row.description,
            location: row.location,
            allDay: row.all_day,
            startsAt: newStart.toISOString(),
            endsAt: new Date(newStart.getTime() + duration).toISOString(),
          },
          'this',
        )
        return
      }
      await eventService.move(o, newStart)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const destinations: DestinationOption[] = [
    { id: PLANNER_SOURCE_ID, label: `My Planner · ${workspace.name}`, kind: 'planner' },
    ...sourcesData.writableCalendars.map((s) => ({ id: s.id, label: `Outlook · ${s.label} · ${s.sublabel}`, kind: 'outlook' as const })),
  ]
  const editingExternal = form?.mode === 'edit' ? externalOf(form.occurrence) : undefined
  const canCreate = canEdit || sourcesData.writableCalendars.length > 0

  const now = new Date()
  const defaultStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), now.getHours() + 1)

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-[560px] flex-col gap-4 md:h-[calc(100dvh-9.5rem)] lg:h-[calc(100dvh-10rem)]">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-semibold tracking-tight md:text-2xl">{viewTitle(view, cursor, prefs.weekStartsOn)}</h1>
          {view === 'day' && (
            <Button variant="outline" onClick={() => void openDayPage()}>
              <NotebookPen /> Página do dia
            </Button>
          )}
          {canCreate && (
            <Button onClick={() => openCreate(defaultStart, false)}>
              <Plus /> <span className="hidden sm:inline">Novo evento</span>
              <span className="sr-only sm:hidden">Novo evento</span>
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <Button variant="outline" onClick={() => setCursor(new Date())}>
              Hoje
            </Button>
            <Button variant="ghost" size="icon" aria-label="Anterior" onClick={() => setCursor(shiftCursor(view, cursor, -1))}>
              <ChevronLeft />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Próximo" onClick={() => setCursor(shiftCursor(view, cursor, 1))}>
              <ChevronRight />
            </Button>
          </div>
          <Segmented label="Visualização" value={view} onChange={(next) => go(next, cursor)} options={VIEWS} className="order-last w-full sm:order-none sm:w-auto" />
          <div className="relative ml-auto min-w-40 flex-1 sm:max-w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <Input
              type="search"
              placeholder="Buscar neste período"
              aria-label="Buscar eventos neste período"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <CalendarFilters categories={categories} sources={sourcesData.sources} onManageCategories={() => setCategoriesOpen(true)} />
        </div>
      </header>

      {!canEdit && <p className="-mt-2 text-xs text-fg-muted">Você tem acesso somente de leitura neste workspace.</p>}

      {view === 'year' && (
        <YearView
          cursor={cursor}
          occurrences={occurrences}
          weekStartsOn={prefs.weekStartsOn}
          onOpenMonth={(d) => go('month', d)}
          onOpenDay={(d) => go('day', d)}
        />
      )}
      {view === 'month' && (
        <MonthView
          cursor={cursor}
          days={range.days}
          occurrences={occurrences}
          tasks={visibleTasks}
          categories={categoryMap}
          pendingIds={pendingIds}
          canEdit={canEdit}
          onSelect={setSelected}
          onCreateAt={openCreate}
          onOpenDay={(d) => go('day', d)}
        />
      )}
      {(view === 'week' || view === 'day') && (
        <TimeGridView
          days={range.days}
          occurrences={occurrences}
          categories={categoryMap}
          pendingIds={pendingIds}
          canEdit={canEdit}
          onSelect={setSelected}
          onCreateAt={openCreate}
          onMove={handleMove}
        />
      )}
      {view === 'list' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ListView
            days={range.days}
            occurrences={occurrences}
            tasks={visibleTasks}
            categories={categoryMap}
            pendingIds={pendingIds}
            onSelect={setSelected}
            searching={!!search.trim()}
          />
        </div>
      )}

      <EventDetailsDialog
        occurrence={selected}
        onOpenChange={(open) => !open && setSelected(null)}
        categories={categoryMap}
        workspaceName={workspace.name}
        pending={!!selected && pendingIds.has(selected.event.id)}
        canEdit={canEdit}
        onEdit={() => selected && requestEdit(selected)}
        onDelete={() => selected && requestDelete(selected)}
      />

      {scopeFor && (
        <ScopeDialog
          open
          action={scopeFor.action}
          onOpenChange={(open) => !open && setScopeFor(null)}
          onChoose={(scope) => {
            const o = scopeFor.occurrence
            setScopeFor(null)
            if (externalOf(o) && scopeFor.action === 'delete') {
              setConfirmExternalDelete({ occurrence: o, scope: scope === 'all' ? 'series' : 'this' })
              return
            }
            if (scopeFor.action === 'delete') void runDelete(o, scope)
            else setForm({ mode: 'edit', occurrence: o, scope, initial: initialFromEvent(o.event, o, scope) })
          }}
        />
      )}

      {form && (
        <EventFormDialog
          open
          onOpenChange={(open) => !open && setForm(null)}
          title={form.mode === 'create' ? 'Novo evento' : 'Editar evento'}
          initial={form.initial}
          categories={categories}
          workspaceName={workspace.name}
          lockRecurrence={
            (form.mode === 'edit' && form.scope === 'this' && !!form.occurrence.event.recurrence_rule) || !!editingExternal?.row.series_master_id
          }
          destinations={form.mode === 'create' ? destinations.filter((d) => d.kind === 'outlook' || canEdit) : undefined}
          fixedDestination={
            editingExternal
              ? { id: editingExternal.source.id, label: `Outlook · ${editingExternal.source.label} · ${editingExternal.source.sublabel}`, kind: 'outlook' }
              : undefined
          }
          onSubmit={submitForm}
        />
      )}

      <ConfirmDialog
        open={!!confirmExternalDelete}
        onOpenChange={(o) => !o && setConfirmExternalDelete(null)}
        title="Excluir no Outlook?"
        description={
          confirmExternalDelete
            ? `“${confirmExternalDelete.occurrence.event.title}” será excluído ${confirmExternalDelete.scope === 'series' ? '(a série inteira) ' : ''}na conta ${externalOf(confirmExternalDelete.occurrence)?.source.label ?? 'Outlook'}, inclusive no Outlook. Para apenas ocultar, desmarque a agenda nos filtros.`
            : ''
        }
        confirmLabel="Excluir no Outlook"
        destructive
        onConfirm={async () => {
          if (!confirmExternalDelete) return
          const external = externalOf(confirmExternalDelete.occurrence)
          if (external) await outlookService.deleteEvent(external.row, confirmExternalDelete.scope)
          toast.success('Exclusão enviada ao Outlook.')
        }}
      />

      <CategoryManagerDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} workspaceId={workspace.id} categories={categories} />
    </div>
  )
}
