import { beforeAll, describe, expect, it } from 'vitest'
import { simplify } from '@/canvas/geometry'
import { StrokeManager } from '@/canvas/StrokeManager'
import type { CanvasStroke } from '@/canvas/types'
import type { EventRow, TaskRow } from '@/infrastructure/supabase/database.types'
import { layoutDay } from '@/modules/calendar/lib/layout'
import { expandOccurrences } from '@/modules/calendar/lib/occurrences'
import { DEFAULT_TASK_FILTER, filterTasks, sortTasks } from '@/services/tasks/taskRules'

/**
 * Orçamentos de desempenho com volumes bem acima do uso típico. Limites folgados
 * (máquinas de CI variam), mas pegam regressões de complexidade (ex.: O(n²)).
 */
const time = (fn: () => void) => {
  const t = performance.now()
  fn()
  return performance.now() - t
}

/**
 * Calibração: mede uma carga fixa de referência (~15 ms numa máquina comum) e escala os
 * limites pela lentidão atual. Máquina sobrecarregada ou CI lenta não geram falso alarme;
 * uma regressão de complexidade (ex.: O(n²)) continua estourando o limite.
 */
const REFERENCE_MS = 15
function machineFactor(): number {
  const data = Array.from({ length: 200_000 }, (_, i) => (i * 7919) % 100_003)
  const samples = [0, 1, 2].map(() => time(() => [...data].sort((a, b) => a - b)))
  return Math.max(1, Math.min(...samples) / REFERENCE_MS)
}
let factor = 1
const budget = (ms: number) => ms * factor

function event(i: number, rule: string | null = null): EventRow {
  const start = new Date(Date.UTC(2026, 11, 1 + (i % 28), 8 + (i % 10)))
  return {
    id: `e${i}`, workspace_id: 'ws', title: `Evento ${i}`, description: '', location: '', starts_at: start.toISOString(),
    ends_at: new Date(start.getTime() + 3600_000).toISOString(), all_day: false, timezone: 'America/Sao_Paulo',
    recurrence_rule: rule, recurrence_exdates: [], recurrence_parent_id: null, original_start: null, category_id: null,
    color: null, reminder_minutes: [], attendees: [], created_by: null, updated_by: null, created_at: '', updated_at: '', version: 1, deleted_at: null,
  }
}

describe('orçamentos de desempenho', () => {
  beforeAll(() => {
    factor = machineFactor()
  })

  it('agenda: 2000 eventos + 100 séries diárias expandidos num mês em < 300 ms', () => {
    const events = [...Array.from({ length: 2000 }, (_, i) => event(i)), ...Array.from({ length: 100 }, (_, i) => event(5000 + i, 'FREQ=DAILY'))]
    let count = 0
    const ms = time(() => {
      count = expandOccurrences(events, new Date(2026, 11, 1), new Date(2027, 0, 1)).length
    })
    expect(count).toBeGreaterThan(3500) // séries começam em dias diferentes do mês
    expect(ms).toBeLessThan(budget(300))
  })

  it('agenda: layout de 300 eventos sobrepostos num dia em < 50 ms', () => {
    const day = new Date(2026, 11, 15)
    const occ = Array.from({ length: 300 }, (_, i) => {
      const start = new Date(2026, 11, 15, 8, (i * 7) % 600)
      return { key: `${i}`, event: event(i), start, end: new Date(start.getTime() + 90 * 60_000), allDay: false, originalStart: '', recurring: false }
    })
    expect(time(() => layoutDay(occ, day))).toBeLessThan(budget(50))
  })

  it('tarefas: filtrar e ordenar 20 000 em < 150 ms', () => {
    const tasks = Array.from({ length: 20_000 }, (_, i) => ({
      id: `${i}`, title: `Tarefa ${i}`, description: '', status: i % 3 ? 'todo' : 'done', priority: (['low', 'medium', 'high', 'urgent'] as const)[i % 4],
      due_date: `2026-12-${String((i % 28) + 1).padStart(2, '0')}`, due_time: null, deleted_at: null, created_at: '', category_id: null, assignee_id: null,
    })) as unknown as TaskRow[]
    expect(time(() => sortTasks(filterTasks(tasks, { ...DEFAULT_TASK_FILTER, search: 'tarefa 1' }, 'u'), 'priority'))).toBeLessThan(budget(150))
  })

  it('canvas: borracha sobre página com 5000 traços em < 30 ms por toque', () => {
    const m = new StrokeManager()
    const strokes: CanvasStroke[] = Array.from({ length: 5000 }, (_, i) => ({
      id: `${i}`, tool: 'pen', color: '#000000', width: 2, sortOrder: i,
      points: Array.from({ length: 40 }, (_, j) => ({ x: (i % 50) * 20 + j, y: Math.floor(i / 50) * 14 + Math.sin(j) * 3, pressure: 0.5, time: j })),
    }))
    m.load(strokes)
    m.all() // aquece a ordenação
    expect(time(() => m.hit(500, 700, 10))).toBeLessThan(budget(30))
  })

  it('canvas: simplificar traço de 10 000 pontos em < 50 ms', () => {
    const pts = Array.from({ length: 10_000 }, (_, i) => ({ x: i * 0.3, y: Math.sin(i / 20) * 40, pressure: 0.5, time: i }))
    expect(time(() => simplify(pts, 0.25))).toBeLessThan(budget(50))
  })
})
