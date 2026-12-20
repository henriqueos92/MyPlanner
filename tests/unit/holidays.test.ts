import { describe, expect, it } from 'vitest'
import { brazilianHolidays, easterSunday } from '@/modules/calendar/lib/holidays'
import { buildSources, holidayEvents, HOLIDAY_SOURCE_ID, isSourceVisible } from '@/modules/calendar/lib/sources'

describe('feriados nacionais', () => {
  it('calcula a Páscoa', () => {
    expect(easterSunday(2026)).toEqual({ month: 4, day: 5 })
    expect(easterSunday(2027)).toEqual({ month: 3, day: 28 })
    expect(easterSunday(2025)).toEqual({ month: 4, day: 20 })
  })
  it('2026: datas móveis e fixas', () => {
    const h = brazilianHolidays(2026)
    const on = (d: string) => h.filter((x) => x.date === d).map((x) => x.name)
    expect(on('2026-02-16')).toEqual(['Carnaval'])
    expect(on('2026-02-17')).toEqual(['Carnaval'])
    expect(on('2026-04-03')).toEqual(['Sexta-feira Santa'])
    expect(on('2026-06-04')).toEqual(['Corpus Christi'])
    expect(on('2026-11-20')).toEqual(['Dia Nacional de Zumbi e da Consciência Negra'])
    expect(on('2026-12-25')).toEqual(['Natal'])
    expect(h.filter((x) => x.kind === 'national')).toHaveLength(10)
  })
  it('Consciência Negra só é feriado nacional a partir de 2024', () => {
    expect(brazilianHolidays(2023).some((x) => x.date.endsWith('11-20'))).toBe(false)
  })
  it('vira evento de dia inteiro, somente leitura, e pode ser ocultado', () => {
    const source = buildSources([], [], 'Pessoal').find((s) => s.id === HOLIDAY_SOURCE_ID)!
    expect(source.canEdit).toBe(false)
    const ev = holidayEvents(source, 2026, 2026).find((e) => e.title === 'Natal')!
    expect(ev.all_day).toBe(true)
    expect(ev.starts_at).toBe('2026-12-25T00:00:00.000Z')
    expect(ev.ends_at).toBe('2026-12-26T00:00:00.000Z')
    expect(isSourceVisible('work', [], source)).toBe(true)
    expect(isSourceVisible('custom', [HOLIDAY_SOURCE_ID], source)).toBe(false)
  })
})
