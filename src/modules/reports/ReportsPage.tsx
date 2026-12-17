import { useLiveQuery } from 'dexie-react-hooks'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Segmented } from '@/components/ui/segmented'
import { useNow } from '@/hooks/useNow'
import { useCategories, useEvents, useTasks } from '@/hooks/usePlannerData'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import type { ExternalEventRow } from '@/infrastructure/supabase/database.types'
import { expandOccurrences } from '@/modules/calendar/lib/occurrences'
import { useGoals, useHabitLogs, useHabits, useProjects } from '@/modules/planning/hooks'
import { formatNumber } from '@/services/planning/planningRules'
import { formatHours, goalsReport, habitReport, periodOf, shiftPeriod, taskReport, timeReport, type PeriodKind } from '@/services/reports/reportRules'
import { useCalendarPrefs } from '@/stores/calendarPrefsStore'
import { useActiveWorkspace } from '@/stores/workspaceStore'
import { BarChart, Breakdown } from './BarChart'

const KINDS: { value: PeriodKind; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mês' },
  { value: 'quarter', label: 'Trimestre' },
  { value: 'year', label: 'Ano' },
]
const EMPTY: ExternalEventRow[] = []
const pct = (r: number | null) => (r === null ? '—' : `${Math.round(r * 100)}%`)

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <span className="text-sm text-fg-muted">{label}</span>
      <span className="text-2xl font-semibold tabular-nums tracking-tight">{value}</span>
      {hint && <span className="text-xs text-fg-muted">{hint}</span>}
    </Card>
  )
}

export function ReportsPage() {
  const workspace = useActiveWorkspace()
  const { weekStartsOn } = useCalendarPrefs()
  const [kind, setKind] = useState<PeriodKind>('week')
  const now = useNow()
  const [cursor, setCursor] = useState(() => new Date())
  const period = useMemo(() => periodOf(kind, cursor, weekStartsOn), [kind, cursor, weekStartsOn])

  const tasks = useTasks(workspace?.id)
  const events = useEvents(workspace?.id)
  const categories = useCategories(workspace?.id)
  const projects = useProjects(workspace?.id)
  const goals = useGoals(workspace?.id)
  const habits = useHabits(workspace?.id)
  const logs = useHabitLogs(workspace?.id)
  const external = useLiveQuery(async () => (hasLocalDb() ? getLocalDb().externalEvents.where('starts_at').below(period.end.toISOString()).toArray() : EMPTY), [period.end]) ?? EMPTY

  const t = useMemo(() => taskReport(tasks, period), [tasks, period])
  const time = useMemo(() => timeReport(expandOccurrences(events, period.start, period.end), external, period), [events, external, period])
  const h = useMemo(() => habitReport(habits.filter((x) => !x.archived_at), logs, period), [habits, logs, period])
  const g = useMemo(() => goalsReport(goals, period), [goals, period])

  const cat = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories])
  const proj = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects])
  const bars = (values: number[]) => period.buckets.map((b, i) => ({ key: b.key, label: b.label, title: b.title, value: values[i] }))
  const toRows = (m: Map<string | null, number>, name: (id: string | null) => { name: string; color?: string }) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).map(([id, value]) => ({ key: id ?? 'none', value, ...name(id) }))
  const habitsDone = h.reduce((s, r) => s + r.done, 0)
  const habitsExpected = h.reduce((s, r) => s + r.expected, 0)

  if (!workspace) return null
  const isCurrent = now >= period.start && now < period.end

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Relatórios" description={`${workspace.name} · seus dados deste aparelho, inclusive offline`} />

      <div className="flex flex-wrap items-center gap-3">
        <Segmented label="Período" value={kind} onChange={setKind} options={KINDS} className="w-full max-w-md" />
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Período anterior" onClick={() => setCursor((c) => shiftPeriod(kind, c, -1))}>
            <ChevronLeft />
          </Button>
          <h2 className="min-w-44 text-center font-semibold" aria-live="polite">
            {period.label}
          </h2>
          <Button variant="ghost" size="icon" aria-label="Próximo período" onClick={() => setCursor((c) => shiftPeriod(kind, c, 1))}>
            <ChevronRight />
          </Button>
          {!isCurrent && (
            <Button variant="outline" size="sm" onClick={() => setCursor(new Date())}>
              Atual
            </Button>
          )}
        </div>
      </div>

      <section aria-label="Resumo" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Tarefas concluídas" value={String(t.completed)} hint={`${t.created} criadas no período`} />
        <Stat label="No prazo" value={pct(t.onTimeRate)} hint={t.overdueOpen ? `${t.overdueOpen} atrasadas em aberto hoje` : 'Nenhuma atrasada em aberto'} />
        <Stat label="Tempo em compromissos" value={formatHours(time.plannerHours + time.outlookHours)} hint={time.outlookHours ? `${formatHours(time.outlookHours)} do Outlook` : undefined} />
        <Stat label="Hábitos cumpridos" value={habitsExpected ? pct(Math.min(1, habitsDone / habitsExpected)) : '—'} hint={`${habitsDone} de ${habitsExpected} previstos`} />
      </section>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tarefas concluídas</CardTitle>
          </CardHeader>
          <CardContent>
            <BarChart data={bars(t.perBucket)} measure="Tarefas concluídas" />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tempo em compromissos</CardTitle>
            <CardDescription>Eventos com horário do planner e do Outlook (dia inteiro e "livre" não contam)</CardDescription>
          </CardHeader>
          <CardContent>
            <BarChart data={bars(time.perBucket)} measure="Horas" format={formatHours} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Concluídas por projeto</CardTitle>
          </CardHeader>
          <CardContent>
            <Breakdown label="Tarefas concluídas por projeto" rows={toRows(t.byProject, (id) => (id && proj.get(id) ? { name: proj.get(id)!.name, color: proj.get(id)!.color } : { name: 'Sem projeto' }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Concluídas por categoria</CardTitle>
          </CardHeader>
          <CardContent>
            <Breakdown label="Tarefas concluídas por categoria" rows={toRows(t.byCategory, (id) => (id && cat.get(id) ? { name: cat.get(id)!.name, color: cat.get(id)!.color } : { name: 'Sem categoria' }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Tempo por categoria</CardTitle>
            <CardDescription>Somente eventos do planner</CardDescription>
          </CardHeader>
          <CardContent>
            <Breakdown label="Horas por categoria" format={formatHours} rows={toRows(time.byCategory, (id) => (id && cat.get(id) ? { name: cat.get(id)!.name, color: cat.get(id)!.color } : { name: 'Sem categoria' }))} />
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Hábitos</CardTitle>
            <CardDescription>Seus registros no período, até hoje</CardDescription>
          </CardHeader>
          <CardContent>
            {h.length === 0 ? (
              <p className="text-sm text-fg-muted">Sem hábitos ativos no período.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {h.map((r) => (
                  <li key={r.habit.id} className="flex flex-col gap-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate">{r.habit.name}</span>
                      <span className="tabular-nums text-fg-muted">
                        {r.done}/{r.expected} · {pct(r.rate)}
                      </span>
                    </div>
                    <Progress value={r.rate ?? 0} label={`Cumprimento de ${r.habit.name}`} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Metas</CardTitle>
            <CardDescription>{g.completedInPeriod ? `${g.completedInPeriod} concluída(s) no período` : 'Progresso atual das metas em aberto'}</CardDescription>
          </CardHeader>
          <CardContent>
            {g.active.length === 0 ? (
              <p className="text-sm text-fg-muted">Nenhuma meta em aberto.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {g.active.map(({ goal, progress }) => (
                  <li key={goal.id} className="flex flex-col gap-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate">{goal.title}</span>
                      <span className="tabular-nums text-fg-muted">
                        {formatNumber(goal.current_value)}/{formatNumber(goal.target_value)} {goal.unit}
                      </span>
                    </div>
                    <Progress value={progress} label={`Progresso de ${goal.title}`} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
