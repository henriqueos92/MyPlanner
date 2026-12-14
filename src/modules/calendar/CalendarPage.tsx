import { addHours } from 'date-fns'
import { ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { useCategories, useEvents, useTasks } from '@/hooks/usePlannerData'
import { useProfileTimezone } from '@/hooks/useProfileTimezone'
import { CategoryManagerDialog } from '@/modules/categories/CategoryManagerDialog'
import { eventService, type EditScope, type EventInput } from '@/services/calendar/eventService'
import { permissions } from '@/services/workspace/permissions'
import { isCategoryVisible, useCalendarPrefs, type CalendarView } from '@/stores/calendarPrefsStore'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { errorMessage } from '@/lib/utils'
import { CalendarFilters } from './components/CalendarFilters'
import { EventDetailsDialog } from './components/EventDetailsDialog'
import { EventFormDialog, type EventFormInitial } from './components/EventFormDialog'
import { ListView } from './components/ListView'
import { MonthView } from './components/MonthView'
import { ScopeDialog } from './components/ScopeDialog'
import { TimeGridView } from './components/TimeGridView'
import { useCategoryMap, usePendingIds } from './hooks'
import { expandOccurrences, type Occurrence } from './lib/occurrences'
import { shiftCursor, viewRange, viewTitle } from './lib/range'
import { initialFromEvent } from './lib/formInitial'
import { dateKey, deviceTimeZone, timeKey } from './lib/time'

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: 'day', label: 'Dia' },
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mês' },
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

  const [cursor, setCursor] = useState(() => new Date())
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Occurrence | null>(null)
  const [scopeFor, setScopeFor] = useState<{ action: 'edit' | 'delete'; occurrence: Occurrence } | null>(null)
  const [params, setParams] = useSearchParams()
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
  const range = useMemo(() => viewRange(prefs.view, cursor, prefs.weekStartsOn), [prefs.view, cursor, prefs.weekStartsOn])

  const occurrences = useMemo(() => {
    const q = search.trim().toLocaleLowerCase('pt-BR')
    return expandOccurrences(events, range.start, range.end).filter(
      (o) =>
        isCategoryVisible(prefs, o.event.category_id) &&
        (!q || `${o.event.title} ${o.event.location} ${o.event.description}`.toLocaleLowerCase('pt-BR').includes(q)),
    )
  }, [events, range, prefs, search])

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
    if (params.has('novo')) setParams({}, { replace: true })
  }, [params, setParams])

  if (!workspace) return null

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
    if (o.event.recurrence_rule) setScopeFor({ action: 'edit', occurrence: o })
    else setForm({ mode: 'edit', occurrence: o, scope: 'all', initial: initialFromEvent(o.event, o, 'all') })
  }

  function requestDelete(o: Occurrence) {
    setSelected(null)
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

  async function submitForm(input: EventInput) {
    if (!form) return
    if (form.mode === 'create') {
      await eventService.create(workspace!.id, input)
      toast.success('Evento criado.')
    } else {
      await eventService.update(form.occurrence, input, form.scope)
      toast.success('Evento atualizado.')
    }
  }

  async function handleMove(o: Occurrence, newStart: Date) {
    try {
      await eventService.move(o, newStart)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const now = new Date()
  const defaultStart = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate(), now.getHours() + 1)

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-[560px] flex-col gap-4 md:h-[calc(100dvh-5rem)] lg:h-[calc(100dvh-7.5rem)]">
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-semibold tracking-tight md:text-2xl">{viewTitle(prefs.view, cursor, prefs.weekStartsOn)}</h1>
          {canEdit && (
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
            <Button variant="ghost" size="icon" aria-label="Anterior" onClick={() => setCursor(shiftCursor(prefs.view, cursor, -1))}>
              <ChevronLeft />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Próximo" onClick={() => setCursor(shiftCursor(prefs.view, cursor, 1))}>
              <ChevronRight />
            </Button>
          </div>
          <Segmented label="Visualização" value={prefs.view} onChange={(view) => prefs.set({ view })} options={VIEWS} className="order-last w-full sm:order-none sm:w-auto" />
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
          <CalendarFilters categories={categories} onManageCategories={() => setCategoriesOpen(true)} />
        </div>
      </header>

      {!canEdit && <p className="-mt-2 text-xs text-fg-muted">Você tem acesso somente de leitura neste workspace.</p>}

      {prefs.view === 'month' && (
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
          onOpenDay={(d) => {
            setCursor(d)
            prefs.set({ view: 'day' })
          }}
        />
      )}
      {(prefs.view === 'week' || prefs.view === 'day') && (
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
      {prefs.view === 'list' && (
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
          lockRecurrence={form.mode === 'edit' && form.scope === 'this' && !!form.occurrence.event.recurrence_rule}
          onSubmit={submitForm}
        />
      )}

      <CategoryManagerDialog open={categoriesOpen} onOpenChange={setCategoriesOpen} workspaceId={workspace.id} categories={categories} />
    </div>
  )
}
