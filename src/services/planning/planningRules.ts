import type { GoalRow, HabitLogRow, HabitRow, ProjectStatus, TaskRow } from '@/infrastructure/supabase/database.types'
import { dateKey, parseDateKey } from '@/modules/calendar/lib/time'

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  planned: 'Planejado',
  active: 'Em andamento',
  paused: 'Pausado',
  completed: 'Concluído',
  cancelled: 'Cancelado',
}

/** Progresso do projeto pelas tarefas (canceladas não contam). */
export function projectProgress(tasks: TaskRow[]): { done: number; total: number; ratio: number } {
  const relevant = tasks.filter((t) => !t.deleted_at && t.status !== 'cancelled')
  const done = relevant.filter((t) => t.status === 'done').length
  return { done, total: relevant.length, ratio: relevant.length ? done / relevant.length : 0 }
}

/** Progresso de 0 a 1, para metas que crescem (livros lidos) ou diminuem (peso). */
export function goalProgress(goal: Pick<GoalRow, 'start_value' | 'current_value' | 'target_value'>): number {
  const span = goal.target_value - goal.start_value
  if (span === 0) return 0
  return Math.min(1, Math.max(0, (goal.current_value - goal.start_value) / span))
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n)
}

// ---------------------------------------------------------------- hábitos

/** O hábito diário vale neste dia da semana? (semanais valem todos os dias) */
export function isDueOn(habit: Pick<HabitRow, 'frequency' | 'weekdays'>, date: Date): boolean {
  return habit.frequency === 'weekly' || habit.weekdays.includes(date.getDay())
}

function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

function startOfWeek(d: Date): Date {
  return addDays(d, -d.getDay())
}

export function logDates(logs: HabitLogRow[], habitId: string): Set<string> {
  return new Set(logs.filter((l) => l.habit_id === habitId && !l.deleted_at).map((l) => l.log_date))
}

/**
 * Sequência atual:
 * - diário: dias obrigatórios consecutivos cumpridos (hoje ainda pendente não quebra);
 * - semanal: semanas consecutivas com a meta de vezes atingida (a semana atual conta se já foi atingida).
 */
export function currentStreak(habit: HabitRow, done: Set<string>, today = new Date()): number {
  if (habit.frequency === 'weekly') {
    let streak = 0
    let week = startOfWeek(today)
    const countIn = (start: Date) => Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i))).filter((k) => done.has(k)).length
    if (countIn(week) >= habit.times_per_week) streak++
    week = addDays(week, -7)
    for (let i = 0; i < 520 && countIn(week) >= habit.times_per_week; i++) {
      streak++
      week = addDays(week, -7)
    }
    return streak
  }
  let streak = 0
  let day = today
  if (isDueOn(habit, day) && !done.has(dateKey(day))) day = addDays(day, -1) // hoje ainda dá tempo
  for (let i = 0; i < 3650; i++) {
    if (isDueOn(habit, day)) {
      if (!done.has(dateKey(day))) break
      streak++
    }
    day = addDays(day, -1)
  }
  return streak
}

/** Taxa de cumprimento nos últimos N dias (diário: dias obrigatórios; semanal: semanas completas). */
export function completionRate(habit: HabitRow, done: Set<string>, days = 30, today = new Date()): number {
  const created = parseDateKey(habit.created_at.slice(0, 10))
  if (habit.frequency === 'weekly') {
    const weeks = Math.max(1, Math.floor(days / 7))
    let met = 0
    let considered = 0
    for (let w = 1; w <= weeks; w++) {
      const start = addDays(startOfWeek(today), -7 * w)
      if (addDays(start, 6) < created) break
      considered++
      const count = Array.from({ length: 7 }, (_, i) => dateKey(addDays(start, i))).filter((k) => done.has(k)).length
      if (count >= habit.times_per_week) met++
    }
    return considered ? met / considered : 0
  }
  let due = 0
  let hit = 0
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i)
    if (d < created) break
    if (!isDueOn(habit, d)) continue
    if (i === 0 && !done.has(dateKey(d))) continue // hoje ainda pendente
    due++
    if (done.has(dateKey(d))) hit++
  }
  return due ? hit / due : 0
}

export const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
export const WEEKDAY_NAME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

export function describeHabit(h: Pick<HabitRow, 'frequency' | 'weekdays' | 'times_per_week'>): string {
  if (h.frequency === 'weekly') return `${h.times_per_week}× por semana`
  if (h.weekdays.length === 7) return 'Todos os dias'
  if ([1, 2, 3, 4, 5].every((d) => h.weekdays.includes(d)) && h.weekdays.length === 5) return 'Dias úteis'
  return [...h.weekdays].sort().map((d) => WEEKDAY_NAME[d]).join(', ')
}
