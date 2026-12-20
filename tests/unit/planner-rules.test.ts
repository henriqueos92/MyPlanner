import { describe, expect, it } from 'vitest'
import type { EventRow, ReminderRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { initialFromEvent } from '@/modules/calendar/lib/formInitial'
import { NO_RECURRENCE } from '@/modules/calendar/lib/recurrence'
import { eventInputToRow, type EventInput } from '@/services/calendar/eventService'
import { computeDueAlerts } from '@/services/reminders/alerts'
import { nextReminderTime } from '@/services/reminders/reminderService'
import { DEFAULT_TASK_FILTER, filterTasks, isOverdue, sortTasks } from '@/services/tasks/taskRules'

const task = (p: Partial<TaskRow>): TaskRow =>
  ({
    id: crypto.randomUUID(),
    workspace_id: 'ws',
    title: 'T',
    description: '',
    status: 'todo',
    priority: 'medium',
    start_date: null,
    due_date: null,
    due_time: null,
    category_id: null,
    assignee_id: null,
    event_id: null,
    completed_at: null,
    sort_order: 0,
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01',
    updated_at: '',
    version: 1,
    deleted_at: null,
    ...p,
  }) as TaskRow

const input = (p: Partial<EventInput>): EventInput => ({
  title: 'Reunião',
  description: '',
  location: '',
  allDay: false,
  startDate: '2026-12-15',
  startTime: '10:00',
  endDate: '2026-12-15',
  endTime: '11:00',
  timezone: 'America/Sao_Paulo',
  recurrence: NO_RECURRENCE,
  categoryId: null,
  color: null,
  reminderMinutes: [],
  ...p,
})

describe('formulário de evento ↔ banco', () => {
  it('converte horário local do fuso para UTC', () => {
    const row = eventInputToRow(input({}))
    expect(row.starts_at).toBe('2026-12-15T13:00:00.000Z')
    expect(row.ends_at).toBe('2026-12-15T14:00:00.000Z')
  })

  it('dia inteiro: fim exclusivo à meia-noite UTC', () => {
    const row = eventInputToRow(input({ allDay: true, endDate: '2026-12-16' }))
    expect(row).toMatchObject({ starts_at: '2026-12-15T00:00:00.000Z', ends_at: '2026-12-17T00:00:00.000Z', all_day: true })
  })

  it('recusa término antes do início', () => {
    expect(() => eventInputToRow(input({ endTime: '09:00' }))).toThrow(/término/)
  })

  it('ida e volta: o formulário reabre com os mesmos valores', () => {
    const values = input({ allDay: false, timezone: 'Europe/Lisbon', startTime: '22:30', endDate: '2026-12-16', endTime: '01:00' })
    const row = { ...eventInputToRow(values), recurrence_exdates: [], reminder_minutes: [], deleted_at: null } as unknown as EventRow
    const back = initialFromEvent(row, null, 'all')
    expect(back).toMatchObject({ startDate: '2026-12-15', startTime: '22:30', endDate: '2026-12-16', endTime: '01:00', timezone: 'Europe/Lisbon' })
    const allDay = { ...eventInputToRow(input({ allDay: true, endDate: '2026-12-17' })), recurrence_exdates: [], reminder_minutes: [] } as unknown as EventRow
    expect(initialFromEvent(allDay, null, 'all')).toMatchObject({ startDate: '2026-12-15', endDate: '2026-12-17', allDay: true })
  })
})

describe('tarefas', () => {
  const now = new Date(2026, 11, 15, 14, 0)
  it('atraso considera data e hora', () => {
    expect(isOverdue(task({ due_date: '2026-12-14' }), now)).toBe(true)
    expect(isOverdue(task({ due_date: '2026-12-15' }), now)).toBe(false)
    expect(isOverdue(task({ due_date: '2026-12-15', due_time: '13:00' }), now)).toBe(true)
    expect(isOverdue(task({ due_date: '2026-12-14', status: 'done' }), now)).toBe(false)
  })

  it('filtra por status, prazo e busca', () => {
    const list = [
      task({ title: 'Relatório', due_date: '2026-12-14' }),
      task({ title: 'Pagar conta', due_date: '2026-12-15' }),
      task({ title: 'Feita', status: 'done' }),
      task({ title: 'Sem prazo' }),
    ]
    expect(filterTasks(list, DEFAULT_TASK_FILTER, 'u', now)).toHaveLength(3)
    expect(filterTasks(list, { ...DEFAULT_TASK_FILTER, due: 'overdue' }, 'u', now).map((t) => t.title)).toEqual(['Relatório'])
    expect(filterTasks(list, { ...DEFAULT_TASK_FILTER, due: 'today' }, 'u', now).map((t) => t.title)).toEqual(['Pagar conta'])
    expect(filterTasks(list, { ...DEFAULT_TASK_FILTER, status: 'all', search: 'conta' }, 'u', now)).toHaveLength(1)
  })

  it('ordena por prioridade e prazo', () => {
    const list = [task({ title: 'b', priority: 'low', due_date: '2026-12-01' }), task({ title: 'a', priority: 'urgent' })]
    expect(sortTasks(list, 'priority').map((t) => t.title)).toEqual(['a', 'b'])
    expect(sortTasks(list, 'due').map((t) => t.title)).toEqual(['b', 'a'])
  })
})

describe('alertas de lembretes', () => {
  const reminder = (p: Partial<ReminderRow>) =>
    ({ id: 'r1', title: 'Pagar conta', notes: '', remind_at: '2026-12-15T12:00:00Z', recurrence_rule: null, completed_at: null, deleted_at: null, ...p }) as ReminderRow
  const event = (p: Partial<EventRow>) =>
    ({
      id: 'e1',
      title: 'Reunião',
      location: '',
      starts_at: '2026-12-15T13:00:00Z',
      ends_at: '2026-12-15T14:00:00Z',
      all_day: false,
      timezone: 'America/Sao_Paulo',
      recurrence_rule: null,
      recurrence_exdates: [],
      recurrence_parent_id: null,
      original_start: null,
      reminder_minutes: [10],
      deleted_at: null,
      ...p,
    }) as EventRow

  it('dispara lembrete no horário e não repete', () => {
    const now = new Date('2026-12-15T12:01:00Z')
    const alerts = computeDueAlerts([reminder({})], [], now, new Set())
    expect(alerts).toHaveLength(1)
    expect(computeDueAlerts([reminder({})], [], now, new Set([alerts[0].key]))).toHaveLength(0)
    expect(computeDueAlerts([reminder({ completed_at: 'x' })], [], now, new Set())).toHaveLength(0)
  })

  it('não notifica alertas muito antigos (ficam como atrasados)', () => {
    expect(computeDueAlerts([reminder({})], [], new Date('2026-12-15T13:00:00Z'), new Set())).toHaveLength(0)
  })

  it('lembrete de evento com antecedência, inclusive em séries', () => {
    const now = new Date('2026-12-22T12:51:00Z')
    const weekly = event({ recurrence_rule: 'FREQ=WEEKLY' })
    const alerts = computeDueAlerts([], [weekly], now, new Set())
    expect(alerts).toHaveLength(1)
    expect(alerts[0]).toMatchObject({ kind: 'event', title: 'Reunião', body: 'Começa em 10 min' })
  })

  it('lembrete recorrente avança para a próxima data', () => {
    const r = reminder({ remind_at: '2026-12-15T12:00:00Z', recurrence_rule: 'FREQ=MONTHLY' })
    expect(nextReminderTime(r, new Date('2026-12-15T12:00:00Z'), 'America/Sao_Paulo')?.toISOString()).toBe('2027-01-15T12:00:00.000Z')
  })
})
