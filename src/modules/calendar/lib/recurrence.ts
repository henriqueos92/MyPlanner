import { RRule, type Options as RRuleOptions } from 'rrule'

export type RecurrenceFreq = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly'
export type RecurrenceEnd = { type: 'never' } | { type: 'until'; date: string } | { type: 'count'; count: number }

export interface RecurrenceSpec {
  freq: RecurrenceFreq
  interval: number
  /** 0 = segunda … 6 = domingo (convenção do RRULE). */
  byWeekday: number[]
  end: RecurrenceEnd
}

export const NO_RECURRENCE: RecurrenceSpec = { freq: 'none', interval: 1, byWeekday: [], end: { type: 'never' } }

const FREQ_TO_RRULE = {
  daily: RRule.DAILY,
  weekly: RRule.WEEKLY,
  monthly: RRule.MONTHLY,
  yearly: RRule.YEARLY,
} as const

/** Converte o dia da semana JS (0 = domingo) para RRULE (0 = segunda). */
export function jsDayToRRule(day: number): number {
  return (day + 6) % 7
}

export function specToRRule(spec: RecurrenceSpec): string | null {
  if (spec.freq === 'none') return null
  const options: Partial<RRuleOptions> = {
    freq: FREQ_TO_RRULE[spec.freq],
    interval: Math.max(1, Math.min(spec.interval || 1, 365)),
  }
  if (spec.freq === 'weekly' && spec.byWeekday.length > 0) options.byweekday = [...spec.byWeekday].sort()
  if (spec.end.type === 'count') options.count = Math.max(1, Math.min(spec.end.count, 999))
  if (spec.end.type === 'until') {
    const [y, m, d] = spec.end.date.split('-').map(Number)
    options.until = new Date(Date.UTC(y, m - 1, d, 23, 59, 59))
  }
  return RRule.optionsToString(options).replace(/^RRULE:/, '')
}

export function rruleToSpec(rule: string | null | undefined): RecurrenceSpec {
  if (!rule) return NO_RECURRENCE
  const o = RRule.parseString(rule.replace(/^RRULE:/, ''))
  const freq =
    o.freq === RRule.DAILY
      ? 'daily'
      : o.freq === RRule.WEEKLY
        ? 'weekly'
        : o.freq === RRule.MONTHLY
          ? 'monthly'
          : o.freq === RRule.YEARLY
            ? 'yearly'
            : 'none'
  const byWeekday = (Array.isArray(o.byweekday) ? o.byweekday : o.byweekday != null ? [o.byweekday] : []).map((w) =>
    typeof w === 'number' ? w : (w as { weekday: number }).weekday,
  )
  let end: RecurrenceEnd = { type: 'never' }
  if (o.count) end = { type: 'count', count: o.count }
  else if (o.until) end = { type: 'until', date: o.until.toISOString().slice(0, 10) }
  return { freq, interval: o.interval ?? 1, byWeekday, end }
}

const WEEKDAY_NAMES = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo']
const UNIT: Record<Exclude<RecurrenceFreq, 'none'>, [string, string]> = {
  daily: ['dia', 'dias'],
  weekly: ['semana', 'semanas'],
  monthly: ['mês', 'meses'],
  yearly: ['ano', 'anos'],
}

/** Descrição em português, ex.: "A cada 2 semanas às segunda e quarta, 10 vezes". */
export function describeRecurrence(spec: RecurrenceSpec): string {
  if (spec.freq === 'none') return 'Não se repete'
  const [one, many] = UNIT[spec.freq]
  const base =
    spec.interval > 1
      ? `A cada ${spec.interval} ${many}`
      : { daily: 'Todos os dias', weekly: 'Toda semana', monthly: 'Todo mês', yearly: 'Todo ano' }[spec.freq]
  void one
  const days =
    spec.freq === 'weekly' && spec.byWeekday.length > 0
      ? ` (${[...spec.byWeekday].sort().map((d) => WEEKDAY_NAMES[d]).join(', ')})`
      : ''
  const end =
    spec.end.type === 'count'
      ? `, ${spec.end.count} ${spec.end.count === 1 ? 'vez' : 'vezes'}`
      : spec.end.type === 'until'
        ? `, até ${spec.end.date.split('-').reverse().join('/')}`
        : ''
  return base + days + end
}

/** Retorna uma regra que termina antes de `beforeFloating` (para dividir séries). */
export function truncateRule(rule: string, untilFloating: Date): string {
  const o = RRule.parseString(rule.replace(/^RRULE:/, ''))
  delete o.count
  o.until = new Date(untilFloating.getTime() - 1000)
  return RRule.optionsToString(o).replace(/^RRULE:/, '')
}

export function buildRRule(rule: string, dtstartFloating: Date): RRule {
  const o = RRule.parseString(rule.replace(/^RRULE:/, ''))
  return new RRule({ ...o, dtstart: dtstartFloating })
}
