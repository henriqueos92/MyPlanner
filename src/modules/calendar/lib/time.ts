import { TZDate } from '@date-fns/tz'

/** Fuso horário do dispositivo (usado para exibir a agenda). */
export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

export interface WallTime {
  year: number
  month: number // 0-11
  day: number
  hour: number
  minute: number
}

/** Horário "de parede" de um instante em um fuso. */
export function wallTimeIn(instant: Date | string, timeZone: string): WallTime {
  const d = new TZDate(new Date(instant).getTime(), timeZone)
  return { year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), hour: d.getHours(), minute: d.getMinutes() }
}

/** Instante correspondente a um horário de parede em um fuso (trata horário de verão). */
export function instantFromWall(w: WallTime, timeZone: string): Date {
  return new Date(new TZDate(w.year, w.month, w.day, w.hour, w.minute, timeZone).getTime())
}

/** Representação "flutuante": componentes de parede codificados como UTC (usada pela expansão de recorrência). */
export function wallToFloating(w: WallTime): Date {
  return new Date(Date.UTC(w.year, w.month, w.day, w.hour, w.minute))
}

export function floatingToWall(d: Date): WallTime {
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  }
}

/** Data de dia inteiro (YYYY-MM-DD) → meia-noite UTC (armazenamento "flutuante"). */
export function dateKeyToUtcMidnight(dateKey: string): string {
  return `${dateKey}T00:00:00.000Z`
}

/** Meia-noite UTC armazenada → data local equivalente (meia-noite no fuso do dispositivo). */
export function utcMidnightToLocalDate(iso: string): Date {
  const d = new Date(iso)
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
}

/** YYYY-MM-DD de uma data local. */
export function dateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** HH:mm de uma data local. */
export function timeKey(d: Date): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

/** Combina data (YYYY-MM-DD) e hora (HH:mm) no fuso informado. */
export function combineInZone(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = date.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  return instantFromWall({ year, month: month - 1, day, hour, minute }, timeZone)
}

const timeFmt = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
export function formatTime(d: Date): string {
  return timeFmt.format(d)
}

export function formatTimeRange(start: Date, end: Date): string {
  return `${formatTime(start)} – ${formatTime(end)}`
}
