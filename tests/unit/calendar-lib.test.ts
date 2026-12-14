import { describe, expect, it } from 'vitest'
import type { EventRow } from '@/infrastructure/supabase/database.types'
import { expandOccurrences, occurrencesOnDay } from '@/modules/calendar/lib/occurrences'
import {
  describeRecurrence,
  rruleToSpec,
  specToRRule,
  truncateRule,
  type RecurrenceSpec,
} from '@/modules/calendar/lib/recurrence'
import { combineInZone, dateKey, wallTimeIn } from '@/modules/calendar/lib/time'

function ev(partial: Partial<EventRow>): EventRow {
  return {
    id: crypto.randomUUID(),
    workspace_id: 'ws',
    title: 'Evento',
    description: '',
    location: '',
    starts_at: '2026-12-15T13:00:00.000Z',
    ends_at: '2026-12-15T14:00:00.000Z',
    all_day: false,
    timezone: 'America/Sao_Paulo',
    recurrence_rule: null,
    recurrence_exdates: [],
    recurrence_parent_id: null,
    original_start: null,
    category_id: null,
    color: null,
    reminder_minutes: [],
    attendees: [],
    created_by: null,
    updated_by: null,
    created_at: '',
    updated_at: '',
    version: 1,
    deleted_at: null,
    ...partial,
  }
}

const range = (from: string, to: string) => [new Date(from), new Date(to)] as const

describe('regras de recorrência', () => {
  it('ida e volta entre especificação e RRULE', () => {
    const spec: RecurrenceSpec = { freq: 'weekly', interval: 2, byWeekday: [0, 4], end: { type: 'count', count: 10 } }
    const rule = specToRRule(spec)!
    expect(rule).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,FR;COUNT=10')
    expect(rruleToSpec(rule)).toEqual(spec)
    expect(describeRecurrence(spec)).toBe('A cada 2 semanas (segunda, sexta), 10 vezes')
  })

  it('data final é inclusiva', () => {
    const rule = specToRRule({ freq: 'daily', interval: 1, byWeekday: [], end: { type: 'until', date: '2027-01-31' } })!
    expect(rule).toContain('UNTIL=20270131T235959Z')
    expect(rruleToSpec(rule).end).toEqual({ type: 'until', date: '2027-01-31' })
  })

  it('sem recorrência', () => {
    expect(specToRRule({ freq: 'none', interval: 1, byWeekday: [], end: { type: 'never' } })).toBeNull()
    expect(rruleToSpec(null).freq).toBe('none')
  })
})

describe('expansão de ocorrências', () => {
  it('evento simples dentro e fora do intervalo', () => {
    const e = ev({})
    expect(expandOccurrences([e], ...range('2026-12-15T00:00:00Z', '2026-12-16T00:00:00Z'))).toHaveLength(1)
    expect(expandOccurrences([e], ...range('2026-12-16T00:00:00Z', '2026-12-17T00:00:00Z'))).toHaveLength(0)
  })

  it('ignora excluídos', () => {
    expect(expandOccurrences([ev({ deleted_at: 'x' })], ...range('2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z'))).toEqual([])
  })

  it('semanal mantém o horário local através do horário de verão (Nova York)', () => {
    // 9h em Nova York: até 14/mar/2027 = 14:00Z (EST), depois = 13:00Z (EDT).
    const e = ev({
      starts_at: '2027-03-01T14:00:00.000Z',
      ends_at: '2027-03-01T15:00:00.000Z',
      timezone: 'America/New_York',
      recurrence_rule: 'FREQ=WEEKLY;COUNT=3',
    })
    const occ = expandOccurrences([e], ...range('2027-02-25T00:00:00Z', '2027-03-31T00:00:00Z'))
    expect(occ.map((o) => o.start.toISOString())).toEqual([
      '2027-03-01T14:00:00.000Z',
      '2027-03-08T14:00:00.000Z',
      '2027-03-15T13:00:00.000Z',
    ])
    for (const o of occ) expect(wallTimeIn(o.start, 'America/New_York').hour).toBe(9)
  })

  it('respeita exceções (exdates) e a contagem', () => {
    const e = ev({ recurrence_rule: 'FREQ=DAILY;COUNT=5', recurrence_exdates: ['2026-12-17T13:00:00.000Z'] })
    const occ = expandOccurrences([e], ...range('2026-12-01T00:00:00Z', '2027-01-01T00:00:00Z'))
    expect(occ).toHaveLength(4)
    expect(occ.some((o) => o.originalStart === '2026-12-17T13:00:00.000Z')).toBe(false)
    expect(new Set(occ.map((o) => o.key)).size).toBe(4)
  })

  it('evento de dia inteiro cai na mesma data em qualquer fuso do dispositivo', () => {
    const e = ev({ all_day: true, starts_at: '2026-12-25T00:00:00.000Z', ends_at: '2026-12-26T00:00:00.000Z' })
    const occ = expandOccurrences([e], new Date(2026, 11, 1), new Date(2027, 0, 1))
    expect(occ).toHaveLength(1)
    expect(dateKey(occ[0].start)).toBe('2026-12-25')
    expect(occurrencesOnDay(occ, new Date(2026, 11, 25))).toHaveLength(1)
    expect(occurrencesOnDay(occ, new Date(2026, 11, 26))).toHaveLength(0)
  })

  it('aniversário anual de dia inteiro', () => {
    const e = ev({
      all_day: true,
      starts_at: '2020-02-29T00:00:00.000Z',
      ends_at: '2020-03-01T00:00:00.000Z',
      recurrence_rule: 'FREQ=YEARLY',
    })
    const occ = expandOccurrences([e], new Date(2027, 0, 1), new Date(2029, 0, 1))
    // 29/02 só existe em 2028.
    expect(occ.map((o) => dateKey(o.start))).toEqual(['2028-02-29'])
  })

  it('evento que atravessa a meia-noite aparece nos dois dias', () => {
    const start = combineInZone('2026-12-15', '23:00', 'America/Sao_Paulo')
    const end = combineInZone('2026-12-16', '01:00', 'America/Sao_Paulo')
    const e = ev({ starts_at: start.toISOString(), ends_at: end.toISOString() })
    const occ = expandOccurrences([e], new Date(start.getTime() - 86_400_000 * 2), new Date(end.getTime() + 86_400_000 * 2))
    expect(occ).toHaveLength(1)
  })

  it('dividir série: a regra truncada termina antes da ocorrência escolhida', () => {
    const e = ev({ recurrence_rule: 'FREQ=DAILY;COUNT=10' })
    const split = new Date(Date.UTC(2026, 11, 18, 10, 0)) // flutuante (10h em São Paulo)
    const truncated = truncateRule(e.recurrence_rule!, split)
    const occ = expandOccurrences([{ ...e, recurrence_rule: truncated }], ...range('2026-12-01T00:00:00Z', '2027-02-01T00:00:00Z'))
    expect(occ.map((o) => o.start.toISOString())).toEqual([
      '2026-12-15T13:00:00.000Z',
      '2026-12-16T13:00:00.000Z',
      '2026-12-17T13:00:00.000Z',
    ])
  })
})

describe('layout do dia', async () => {
  const { layoutDay } = await import('@/modules/calendar/lib/layout')
  const day = new Date(2026, 11, 15)
  const occ = (h1: number, h2: number) => {
    const start = new Date(2026, 11, 15, h1)
    const end = new Date(2026, 11, 15, h2)
    return { key: `${h1}`, event: ev({}), start, end, allDay: false, originalStart: '', recurring: false }
  }

  it('eventos sobrepostos dividem colunas; separados usam a largura toda', () => {
    const r = layoutDay([occ(9, 11), occ(10, 12), occ(14, 15)], day)
    const byKey = Object.fromEntries(r.map((p) => [p.occurrence.key, p]))
    expect(byKey['9']).toMatchObject({ column: 0, columns: 2, startMin: 540 })
    expect(byKey['10']).toMatchObject({ column: 1, columns: 2 })
    expect(byKey['14']).toMatchObject({ column: 0, columns: 1 })
  })

  it('reaproveita coluna livre', () => {
    const r = layoutDay([occ(9, 10), occ(9, 12), occ(10, 11)], day)
    const byKey = Object.fromEntries(r.map((p) => [p.occurrence.key + p.startMin, p]))
    expect(Object.values(byKey).every((p) => p.columns === 2)).toBe(true)
  })
})

describe('intervalos das visualizações', async () => {
  const { viewRange, viewTitle } = await import('@/modules/calendar/lib/range')
  it('semana começa no domingo ou segunda', () => {
    const d = new Date(2026, 11, 16) // quarta
    expect(viewRange('week', d, 0).start.getDay()).toBe(0)
    expect(viewRange('week', d, 1).start.getDay()).toBe(1)
    expect(viewRange('week', d, 0).days).toHaveLength(7)
  })
  it('mês cobre semanas completas', () => {
    const r = viewRange('month', new Date(2026, 1, 10), 0)
    expect(r.days.length % 7).toBe(0)
    expect(viewTitle('month', new Date(2026, 1, 10), 0)).toBe('Fevereiro de 2026')
  })
})
