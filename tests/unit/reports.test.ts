import { describe, expect, it } from 'vitest'
import type { EventRow, ExternalEventRow, HabitLogRow, HabitRow, TaskRow } from '@/infrastructure/supabase/database.types'
import type { Occurrence } from '@/modules/calendar/lib/occurrences'
import { habitReport, periodOf, shiftPeriod, taskReport, timeReport } from '@/services/reports/reportRules'

const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m, d, h, min)
const task = (p: Partial<TaskRow>): TaskRow =>
  ({ id: crypto.randomUUID(), status: 'todo', due_date: null, completed_at: null, category_id: null, project_id: null, deleted_at: null, created_at: local(2026, 0, 1).toISOString(), ...p }) as TaskRow

describe('períodos', () => {
  it('semana, mês, trimestre e ano com as barras certas', () => {
    const wed = local(2026, 11, 16)
    const w = periodOf('week', wed, 1)
    expect(w.start).toEqual(local(2026, 11, 14))
    expect(w.buckets).toHaveLength(7)
    expect(periodOf('month', wed).buckets).toHaveLength(31)
    expect(periodOf('month', local(2027, 1, 10)).buckets).toHaveLength(28)
    const q = periodOf('quarter', wed)
    expect(q.start).toEqual(local(2026, 9, 1))
    expect(q.end).toEqual(local(2027, 0, 1))
    expect(q.buckets[0].start).toEqual(local(2026, 9, 1))
    expect(q.buckets.at(-1)!.end).toEqual(local(2027, 0, 1))
    expect(periodOf('year', wed).buckets.map((b) => b.label)[0]).toBe('Jan')
    expect(shiftPeriod('quarter', q.start, 1)).toEqual(local(2027, 0, 1))
  })
})

describe('tarefas', () => {
  it('concluídas no período, pontualidade, atrasadas e por barra', () => {
    const p = periodOf('week', local(2026, 11, 16), 0) // 13 a 19/12
    const r = taskReport(
      [
        task({ status: 'done', completed_at: local(2026, 11, 14, 10).toISOString(), due_date: '2026-12-15' }),
        task({ status: 'done', completed_at: local(2026, 11, 16, 9).toISOString(), due_date: '2026-12-15' }),
        task({ status: 'done', completed_at: local(2026, 11, 1).toISOString() }), // fora
        task({ status: 'todo', due_date: '2026-12-10' }),
        task({ status: 'cancelled', due_date: '2026-12-10' }),
        task({ status: 'done', completed_at: local(2026, 11, 15).toISOString(), deleted_at: 'x' }),
      ],
      p,
      local(2026, 11, 16),
    )
    expect(r.completed).toBe(2)
    expect(r.onTimeRate).toBe(0.5)
    expect(r.overdueOpen).toBe(1)
    expect(r.perBucket).toEqual([0, 1, 0, 1, 0, 0, 0])
  })
})

describe('agenda', () => {
  it('soma horas recortadas ao período e ignora dia inteiro e "livre"', () => {
    const p = periodOf('week', local(2026, 11, 16), 0)
    const occ = (s: Date, e: Date, allDay = false): Occurrence => ({ key: 'k', event: { category_id: 'c1' } as EventRow, start: s, end: e, allDay, originalStart: '', recurring: false })
    const ext = (s: Date, e: Date, show_as = 'busy') => ({ starts_at: s.toISOString(), ends_at: e.toISOString(), all_day: false, is_cancelled: false, deleted_at: null, show_as }) as ExternalEventRow
    const r = timeReport(
      [occ(local(2026, 11, 14, 9), local(2026, 11, 14, 10, 30)), occ(local(2026, 11, 12, 23), local(2026, 11, 13, 1)), occ(local(2026, 11, 15), local(2026, 11, 16), true)],
      [ext(local(2026, 11, 15, 14), local(2026, 11, 15, 15)), ext(local(2026, 11, 15, 16), local(2026, 11, 15, 17), 'free')],
      p,
    )
    expect(r.plannerHours).toBe(2.5) // 1,5 h + 1 h dentro da semana
    expect(r.outlookHours).toBe(1)
    expect(r.byCategory.get('c1')).toBe(2.5)
    expect(r.perBucket.slice(0, 3)).toEqual([1, 1.5, 1])
  })
})

describe('hábitos', () => {
  it('cumprimento até hoje e desde a criação', () => {
    const p = periodOf('week', local(2026, 11, 16), 0) // 13 a 19
    const h = { id: 'h', frequency: 'daily', weekdays: [1, 2, 3, 4, 5], times_per_week: 3, created_at: local(2026, 11, 14).toISOString(), deleted_at: null } as HabitRow
    const logs = ['2026-12-14', '2026-12-16'].map((log_date) => ({ habit_id: 'h', log_date, deleted_at: null }) as HabitLogRow)
    const [r] = habitReport([h], logs, p, local(2026, 11, 16, 12))
    expect(r.expected).toBe(3) // seg, ter, qua
    expect(r.done).toBe(2)
  })
})
