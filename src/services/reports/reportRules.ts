import type { ExternalEventRow, GoalRow, HabitLogRow, HabitRow, TaskRow } from '@/infrastructure/supabase/database.types'
import type { Occurrence } from '@/modules/calendar/lib/occurrences'
import { dateKey } from '@/modules/calendar/lib/time'
import { goalProgress, isDueOn, logDates } from '@/services/planning/planningRules'

export type PeriodKind = 'week' | 'month' | 'quarter' | 'year'

export interface Bucket {
  key: string
  label: string
  /** Rótulo completo para leitores de tela e dica de contexto. */
  title: string
  start: Date
  end: Date
}

export interface Period {
  kind: PeriodKind
  start: Date
  end: Date // exclusivo
  label: string
  buckets: Bucket[]
}

const d = (y: number, m: number, day: number) => new Date(y, m, day)
const addDays = (x: Date, n: number) => d(x.getFullYear(), x.getMonth(), x.getDate() + n)
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const dayShort = new Intl.DateTimeFormat('pt-BR', { weekday: 'short' })
const dayFull = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })
const dayMonth = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short' })
const monthYear = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' })

/** Período que contém `cursor`, dividido em barras: dias (semana/mês), semanas (trimestre) ou meses (ano). */
export function periodOf(kind: PeriodKind, cursor: Date, weekStartsOn: 0 | 1 = 0): Period {
  const y = cursor.getFullYear()
  const m = cursor.getMonth()
  if (kind === 'week') {
    const start = addDays(d(y, m, cursor.getDate()), -((cursor.getDay() - weekStartsOn + 7) % 7))
    const end = addDays(start, 7)
    const buckets = Array.from({ length: 7 }, (_, i) => dayBucket(addDays(start, i), dayShort.format(addDays(start, i)).replace('.', '')))
    return { kind, start, end, buckets, label: `${dayMonth.format(start)} – ${dayMonth.format(addDays(end, -1))}` }
  }
  if (kind === 'month') {
    const start = d(y, m, 1)
    const end = d(y, m + 1, 1)
    const n = Math.round((end.getTime() - start.getTime()) / 86_400_000)
    const buckets = Array.from({ length: n }, (_, i) => dayBucket(addDays(start, i), String(i + 1)))
    return { kind, start, end, buckets, label: cap(monthYear.format(start)) }
  }
  if (kind === 'quarter') {
    const q = Math.floor(m / 3)
    const start = d(y, q * 3, 1)
    const end = d(y, q * 3 + 3, 1)
    const buckets: Bucket[] = []
    // Semanas que começam dentro do trimestre (a primeira começa no dia 1).
    for (let s = start, i = 1; s < end; i++) {
      const next = addDays(s, 7 - ((s.getDay() - weekStartsOn + 7) % 7))
      const e = next < end ? next : end
      buckets.push({ key: dateKey(s), label: `S${i}`, title: `Semana de ${dayMonth.format(s)} a ${dayMonth.format(addDays(e, -1))}`, start: s, end: e })
      s = e
    }
    return { kind, start, end, buckets, label: `${q + 1}º trimestre de ${y}` }
  }
  const start = d(y, 0, 1)
  const end = d(y + 1, 0, 1)
  const buckets = Array.from({ length: 12 }, (_, i) => {
    const s = d(y, i, 1)
    return { key: dateKey(s), label: cap(monthShort.format(s).replace('.', '')), title: cap(monthYear.format(s)), start: s, end: d(y, i + 1, 1) }
  })
  return { kind, start, end, buckets, label: String(y) }
}

function dayBucket(day: Date, label: string): Bucket {
  return { key: dateKey(day), label: cap(label), title: cap(dayFull.format(day)), start: day, end: addDays(day, 1) }
}

export function shiftPeriod(kind: PeriodKind, cursor: Date, dir: 1 | -1): Date {
  const y = cursor.getFullYear()
  const m = cursor.getMonth()
  if (kind === 'week') return addDays(cursor, 7 * dir)
  if (kind === 'month') return d(y, m + dir, 1)
  if (kind === 'quarter') return d(y, m + 3 * dir, 1)
  return d(y + dir, 0, 1)
}

function bucketIndex(p: Period, at: Date): number {
  return p.buckets.findIndex((b) => at >= b.start && at < b.end)
}

// ------------------------------------------------------------------ tarefas

export interface TaskReport {
  completed: number
  created: number
  /** Concluídas com prazo, dentro do prazo / com prazo. null quando não há base. */
  onTimeRate: number | null
  /** Em aberto com prazo vencido hoje (independe do período). */
  overdueOpen: number
  perBucket: number[]
  byCategory: Map<string | null, number>
  byProject: Map<string | null, number>
}

export function taskReport(tasks: TaskRow[], p: Period, today = new Date()): TaskReport {
  const live = tasks.filter((t) => !t.deleted_at)
  const perBucket = p.buckets.map(() => 0)
  const byCategory = new Map<string | null, number>()
  const byProject = new Map<string | null, number>()
  let completed = 0
  let withDue = 0
  let onTime = 0
  for (const t of live) {
    if (t.status !== 'done' || !t.completed_at) continue
    const at = new Date(t.completed_at)
    if (at < p.start || at >= p.end) continue
    completed++
    const i = bucketIndex(p, at)
    if (i >= 0) perBucket[i]++
    byCategory.set(t.category_id, (byCategory.get(t.category_id) ?? 0) + 1)
    byProject.set(t.project_id, (byProject.get(t.project_id) ?? 0) + 1)
    if (t.due_date) {
      withDue++
      if (dateKey(at) <= t.due_date) onTime++
    }
  }
  const created = live.filter((t) => {
    const c = new Date(t.created_at)
    return c >= p.start && c < p.end
  }).length
  const todayKey = dateKey(today)
  const overdueOpen = live.filter((t) => (t.status === 'todo' || t.status === 'in_progress') && t.due_date && t.due_date < todayKey).length
  return { completed, created, onTimeRate: withDue ? onTime / withDue : null, overdueOpen, perBucket, byCategory, byProject }
}

// ------------------------------------------------------------------ agenda

export interface TimeReport {
  /** Horas em eventos com horário (dias inteiros não contam). */
  plannerHours: number
  outlookHours: number
  perBucket: number[]
  byCategory: Map<string | null, number>
}

/** Parte de [s, e) que cai em [a, b), em horas. */
function overlapHours(s: Date, e: Date, a: Date, b: Date): number {
  const ms = Math.min(e.getTime(), b.getTime()) - Math.max(s.getTime(), a.getTime())
  return ms > 0 ? ms / 3_600_000 : 0
}

export function timeReport(occurrences: Occurrence[], external: ExternalEventRow[], p: Period): TimeReport {
  const perBucket = p.buckets.map(() => 0)
  const byCategory = new Map<string | null, number>()
  let plannerHours = 0
  let outlookHours = 0
  const add = (s: Date, e: Date) => p.buckets.forEach((b, i) => (perBucket[i] += overlapHours(s, e, b.start, b.end)))
  for (const o of occurrences) {
    if (o.allDay) continue
    const h = overlapHours(o.start, o.end, p.start, p.end)
    if (!h) continue
    plannerHours += h
    byCategory.set(o.event.category_id, (byCategory.get(o.event.category_id) ?? 0) + h)
    add(o.start, o.end)
  }
  for (const ev of external) {
    // "Livre" no Outlook não ocupa a agenda; cópias de eventos do planner já contam acima.
    if (ev.all_day || ev.is_cancelled || ev.deleted_at || ev.show_as === 'free') continue
    const s = new Date(ev.starts_at)
    const e = new Date(ev.ends_at)
    const h = overlapHours(s, e, p.start, p.end)
    if (!h) continue
    outlookHours += h
    add(s, e)
  }
  return { plannerHours, outlookHours, perBucket, byCategory }
}

// ------------------------------------------------------------------ hábitos e metas

export interface HabitReportRow {
  habit: HabitRow
  done: number
  expected: number
  rate: number | null
}

/** Cumprimento no período (até hoje, desde a criação do hábito). */
export function habitReport(habits: HabitRow[], logs: HabitLogRow[], p: Period, today = new Date()): HabitReportRow[] {
  const limit = p.end < addDays(today, 1) ? p.end : addDays(d(today.getFullYear(), today.getMonth(), today.getDate()), 1)
  return habits
    .filter((h) => !h.deleted_at)
    .map((habit) => {
      const set = logDates(logs, habit.id)
      const created = new Date(habit.created_at)
      const from = created > p.start ? d(created.getFullYear(), created.getMonth(), created.getDate()) : p.start
      let done = 0
      let dueDays = 0
      let days = 0
      for (let x = from; x < limit; x = addDays(x, 1)) {
        days++
        if (set.has(dateKey(x))) done++
        if (isDueOn(habit, x)) dueDays++
      }
      const expected = habit.frequency === 'weekly' ? Math.round((days / 7) * habit.times_per_week) : dueDays
      return { habit, done, expected, rate: expected > 0 ? Math.min(1, done / expected) : null }
    })
    .filter((r) => r.expected > 0 || r.done > 0)
}

export function goalsReport(goals: GoalRow[], p: Period): { completedInPeriod: number; active: { goal: GoalRow; progress: number }[] } {
  const live = goals.filter((g) => !g.deleted_at)
  return {
    completedInPeriod: live.filter((g) => g.completed_at && new Date(g.completed_at) >= p.start && new Date(g.completed_at) < p.end).length,
    active: live.filter((g) => !g.completed_at).map((goal) => ({ goal, progress: goalProgress(goal) })),
  }
}

export function formatHours(h: number): string {
  if (h < 1 && h > 0) return `${Math.round(h * 60)} min`
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(h)} h`
}
