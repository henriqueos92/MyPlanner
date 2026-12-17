import { describe, expect, it } from 'vitest'
import type { HabitLogRow, HabitRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { dateKey } from '@/modules/calendar/lib/time'
import { completionRate, currentStreak, describeHabit, goalProgress, isDueOn, logDates, projectProgress } from '@/services/planning/planningRules'

const habit = (p: Partial<HabitRow>): HabitRow =>
  ({ id: 'h', frequency: 'daily', weekdays: [0, 1, 2, 3, 4, 5, 6], times_per_week: 3, created_at: '2026-01-01T00:00:00Z', ...p }) as HabitRow
const log = (d: string): HabitLogRow => ({ id: d, habit_id: 'h', log_date: d, deleted_at: null }) as HabitLogRow
const days = (from: Date, n: number) => Array.from({ length: n }, (_, i) => dateKey(new Date(from.getFullYear(), from.getMonth(), from.getDate() - i)))

describe('projetos e metas', () => {
  it('progresso do projeto ignora canceladas e excluídas', () => {
    const t = (status: string, deleted_at: string | null = null) => ({ status, deleted_at }) as TaskRow
    expect(projectProgress([t('done'), t('todo'), t('cancelled'), t('done', 'x')])).toEqual({ done: 1, total: 2, ratio: 0.5 })
    expect(projectProgress([]).ratio).toBe(0)
  })

  it('meta que cresce e meta que diminui', () => {
    expect(goalProgress({ start_value: 0, current_value: 3, target_value: 12 })).toBe(0.25)
    expect(goalProgress({ start_value: 85, current_value: 81.5, target_value: 78 })).toBe(0.5)
    expect(goalProgress({ start_value: 85, current_value: 90, target_value: 78 })).toBe(0)
    expect(goalProgress({ start_value: 0, current_value: 15, target_value: 12 })).toBe(1)
  })
})

describe('hábitos', () => {
  const wed = new Date(2026, 11, 16) // quarta-feira

  it('dias da semana e descrição', () => {
    const weekdays = habit({ weekdays: [1, 2, 3, 4, 5] })
    expect(isDueOn(weekdays, wed)).toBe(true)
    expect(isDueOn(weekdays, new Date(2026, 11, 13))).toBe(false) // domingo
    expect(describeHabit(weekdays)).toBe('Dias úteis')
    expect(describeHabit(habit({ frequency: 'weekly', times_per_week: 3 }))).toBe('3× por semana')
  })

  it('sequência diária: hoje pendente não quebra; falha quebra', () => {
    const h = habit({})
    const done = logDates(days(new Date(2026, 11, 15), 5).map(log), 'h') // 11 a 15, hoje (16) pendente
    expect(currentStreak(h, done, wed)).toBe(5)
    done.delete('2026-12-13')
    expect(currentStreak(h, done, wed)).toBe(2)
  })

  it('sequência em dias úteis pula o fim de semana', () => {
    const h = habit({ weekdays: [1, 2, 3, 4, 5] })
    const done = logDates(['2026-12-16', '2026-12-15', '2026-12-14', '2026-12-11', '2026-12-10'].map(log), 'h')
    expect(currentStreak(h, done, wed)).toBe(5)
  })

  it('sequência semanal conta semanas com a meta atingida', () => {
    const h = habit({ frequency: 'weekly', times_per_week: 2 })
    // semana atual (13–19): 1 vez; semana anterior (6–12): 2; antes (29/11–5/12): 3
    const done = logDates(['2026-12-14', '2026-12-08', '2026-12-10', '2026-11-30', '2026-12-01', '2026-12-02'].map(log), 'h')
    expect(currentStreak(h, done, wed)).toBe(2)
  })

  it('taxa de cumprimento considera só dias obrigatórios desde a criação', () => {
    const h = habit({ created_at: '2026-12-07T00:00:00Z' })
    const done = logDates(['2026-12-15', '2026-12-14', '2026-12-10'].map(log), 'h')
    // 7 a 15 = 9 dias obrigatórios (hoje pendente não conta) → 3/9
    expect(completionRate(h, done, 30, wed)).toBeCloseTo(3 / 9)
  })
})
