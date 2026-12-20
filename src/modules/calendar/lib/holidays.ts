/**
 * Feriados nacionais do Brasil, calculados localmente (funciona offline, sem API).
 *
 * Feriados nacionais (Leis 662/1949, 6.802/1980, 10.607/2002 e 14.759/2023) e os pontos
 * facultativos nacionais mais usados (Carnaval e Corpus Christi), marcados como tal.
 * Feriados estaduais e municipais não entram: variam por cidade.
 */

export interface Holiday {
  /** Data local no formato YYYY-MM-DD. */
  date: string
  name: string
  /** `national`: feriado por lei; `optional`: ponto facultativo nacional. */
  kind: 'national' | 'optional'
}

const pad = (n: number) => String(n).padStart(2, '0')
const key = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano). */
export function easterSunday(year: number): { month: number; day: number } {
  const a = year % 19
  const b = Math.floor(year / 100)
  const c = year % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = Math.floor((a + 11 * h + 22 * l) / 451)
  const month = Math.floor((h + l - 7 * m + 114) / 31)
  const day = ((h + l - 7 * m + 114) % 31) + 1
  return { month, day }
}

function shift(year: number, month: number, day: number, days: number): string {
  const dt = new Date(Date.UTC(year, month - 1, day + days))
  return key(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

export function brazilianHolidays(year: number): Holiday[] {
  const easter = easterSunday(year)
  const fromEaster = (days: number) => shift(year, easter.month, easter.day, days)
  const list: Holiday[] = [
    { date: key(year, 1, 1), name: 'Confraternização Universal', kind: 'national' },
    { date: fromEaster(-48), name: 'Carnaval', kind: 'optional' },
    { date: fromEaster(-47), name: 'Carnaval', kind: 'optional' },
    { date: fromEaster(-2), name: 'Sexta-feira Santa', kind: 'national' },
    { date: key(year, 4, 21), name: 'Tiradentes', kind: 'national' },
    { date: key(year, 5, 1), name: 'Dia do Trabalho', kind: 'national' },
    { date: fromEaster(60), name: 'Corpus Christi', kind: 'optional' },
    { date: key(year, 9, 7), name: 'Independência do Brasil', kind: 'national' },
    { date: key(year, 10, 12), name: 'Nossa Senhora Aparecida', kind: 'national' },
    { date: key(year, 11, 2), name: 'Finados', kind: 'national' },
    { date: key(year, 11, 15), name: 'Proclamação da República', kind: 'national' },
    { date: key(year, 12, 25), name: 'Natal', kind: 'national' },
  ]
  // Lei 14.759/2023: Dia Nacional de Zumbi e da Consciência Negra, feriado nacional a partir de 2024.
  if (year >= 2024) list.push({ date: key(year, 11, 20), name: 'Dia Nacional de Zumbi e da Consciência Negra', kind: 'national' })
  return list.sort((x, y) => x.date.localeCompare(y.date))
}

export function holidaysBetween(fromYear: number, toYear: number): Holiday[] {
  const out: Holiday[] = []
  for (let y = fromYear; y <= toYear; y++) out.push(...brazilianHolidays(y))
  return out
}

export function holidayTitle(h: Holiday): string {
  return h.kind === 'optional' ? `${h.name} (ponto facultativo)` : h.name
}
