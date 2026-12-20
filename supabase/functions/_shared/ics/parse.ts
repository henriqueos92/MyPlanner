// Leitura de calendários publicados (.ics / iCalendar) — Outlook "Publicar calendário",
// Google, iCloud. Somente leitura: transforma o arquivo em linhas de external_events,
// expandindo recorrências (com exceções e EXDATE) dentro de uma janela de datas.
// Lógica pura (sem Deno/Supabase): testada no Vitest.
import ICAL from 'ical.js'
import type { ExternalEventFields } from '../microsoft/mapping.ts'

/** Hosts aceitos (evita que o servidor seja usado para buscar endereços arbitrários). */
export const ALLOWED_FEED_HOSTS = [
  'outlook.office365.com',
  'outlook.office.com',
  'outlook.live.com',
  'calendar.google.com',
  'icloud.com',
]

export class FeedError extends Error {}

/** webcal:// → https://; valida o host. Lança FeedError com mensagem para o usuário. */
export function normalizeFeedUrl(raw: string): string {
  let value = raw.trim()
  if (/^webcals?:\/\//i.test(value)) value = value.replace(/^webcals?:\/\//i, 'https://')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new FeedError('Link inválido. Cole o link ICS completo, começando com https:// ou webcal://.')
  }
  if (url.protocol !== 'https:') throw new FeedError('O link precisa usar https.')
  if (url.username || url.password || url.port) throw new FeedError('Link inválido.')
  const host = url.hostname.toLowerCase()
  const ok = ALLOWED_FEED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
  if (!ok) throw new FeedError('Por enquanto são aceitos links do Outlook, Google Agenda e iCloud.')
  return url.toString()
}

export interface ParsedFeed {
  name: string
  events: ExternalEventFields[]
  truncated: boolean
}

const MAX_EVENTS = 5000
const MAX_OCCURRENCES_PER_SERIES = 1500

/** Diferença (ms) entre o horário local em `timeZone` e UTC no instante `utcMs`. */
function tzOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs))
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second')) - utcMs
}

function isIanaZone(tz: string | null): tz is string {
  if (!tz) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz })
    return true
  } catch {
    return false
  }
}

function isFloating(t: ICAL.Time): boolean {
  return !t.zone || t.zone === ICAL.Timezone.localTimezone || t.zone.tzid === 'floating'
}

/** Instante UTC (ISO) de um ICAL.Time; `tzid` é o TZID original quando não havia VTIMEZONE. */
function toUtcIso(t: ICAL.Time, tzid: string | null): string {
  if (isFloating(t)) {
    const wall = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second)
    if (isIanaZone(tzid)) {
      let utc = wall - tzOffsetMs(wall, tzid)
      utc = wall - tzOffsetMs(utc, tzid) // ajuste perto da troca de horário de verão
      return new Date(utc).toISOString()
    }
    return new Date(wall).toISOString() // sem fuso conhecido: trata como UTC
  }
  return new Date(t.toUnixTime() * 1000).toISOString()
}

function dateOnlyIso(t: ICAL.Time): string {
  return new Date(Date.UTC(t.year, t.month - 1, t.day)).toISOString()
}

function text(comp: ICAL.Component, name: string): string {
  const v = comp.getFirstPropertyValue(name)
  return typeof v === 'string' ? v : v == null ? '' : String(v)
}

const TEAMS_LINK = /https:\/\/teams\.microsoft\.com\/l\/meetup-join\/[^\s>"]+/

function showAs(comp: ICAL.Component): string | null {
  const busy = text(comp, 'x-microsoft-cdo-busystatus').toLowerCase()
  if (busy) return busy === 'oof' ? 'oof' : busy === 'workingelsewhere' ? 'workingElsewhere' : busy
  return text(comp, 'transp').toUpperCase() === 'TRANSPARENT' ? 'free' : null
}

function organizer(comp: ICAL.Component): { name: string; email: string } | null {
  const prop = comp.getFirstProperty('organizer')
  if (!prop) return null
  const email = String(prop.getFirstValue() ?? '').replace(/^mailto:/i, '')
  const cn = prop.getParameter('cn')
  return { name: typeof cn === 'string' ? cn : '', email }
}

function fields(
  item: ICAL.Event,
  start: ICAL.Time,
  end: ICAL.Time,
  tzid: string | null,
  extra: { id: string; series: string | null; type: string },
): ExternalEventFields {
  const comp = item.component
  const allDay = start.isDate
  const startsAt = allDay ? dateOnlyIso(start) : toUtcIso(start, tzid)
  let endsAt = allDay ? dateOnlyIso(end) : toUtcIso(end, tzid)
  if (endsAt < startsAt) endsAt = startsAt
  const description = (item.description ?? '').slice(0, 10000)
  return {
    external_event_id: extra.id,
    series_master_id: extra.series,
    ical_uid: item.uid || null,
    event_type: extra.type,
    title: (item.summary ?? '').trim() || '(sem título)',
    location: item.location ?? '',
    description,
    starts_at: startsAt,
    ends_at: endsAt,
    all_day: allDay,
    timezone: tzid ?? 'UTC',
    is_cancelled: text(comp, 'status').toUpperCase() === 'CANCELLED',
    show_as: showAs(comp),
    organizer: organizer(comp),
    attendees: [],
    web_link: null,
    online_meeting_url: text(comp, 'x-microsoft-skypeteamsmeetingurl') || description.match(TEAMS_LINK)?.[0] || null,
    change_key: text(comp, 'sequence') || null,
    original_updated_at: null,
  }
}

function eventEnd(start: ICAL.Time, end: ICAL.Time | null, duration: ICAL.Duration | null): ICAL.Time {
  if (end) return end
  const e = start.clone()
  if (duration) e.addDuration(duration)
  else if (start.isDate) e.day += 1
  return e
}

/** Lê o arquivo .ics e devolve as ocorrências que tocam [windowStart, windowEnd). */
export function parseIcs(raw: string, windowStart: Date, windowEnd: Date): ParsedFeed {
  let root: ICAL.Component
  try {
    root = new ICAL.Component(ICAL.parse(raw))
  } catch {
    throw new FeedError('O link não devolveu um calendário válido (arquivo .ics).')
  }
  if (root.name !== 'vcalendar') throw new FeedError('O link não devolveu um calendário válido (arquivo .ics).')

  for (const vtz of root.getAllSubcomponents('vtimezone')) {
    try {
      ICAL.TimezoneService.register(new ICAL.Timezone(vtz))
    } catch {
      // fuso malformado: as horas desse fuso caem no tratamento por TZID/UTC
    }
  }

  const name = text(root, 'x-wr-calname').trim() || 'Calendário'
  const masters = new Map<string, ICAL.Event>()
  const exceptions: ICAL.Event[] = []
  for (const vevent of root.getAllSubcomponents('vevent')) {
    const ev = new ICAL.Event(vevent)
    if (!ev.uid || !ev.startDate) continue
    if (vevent.hasProperty('recurrence-id')) exceptions.push(ev)
    else masters.set(ev.uid, ev)
  }
  const orphans: ICAL.Event[] = []
  for (const ex of exceptions) {
    const master = masters.get(ex.uid)
    if (master) master.relateException(ex)
    else orphans.push(ex)
  }

  const from = ICAL.Time.fromJSDate(windowStart, true)
  const until = ICAL.Time.fromJSDate(windowEnd, true)
  const startMs = windowStart.getTime()
  const endMs = windowEnd.getTime()
  const inWindow = (f: ExternalEventFields) => Date.parse(f.starts_at) < endMs && Math.max(Date.parse(f.ends_at), Date.parse(f.starts_at) + 1) > startMs

  const events: ExternalEventFields[] = []
  let truncated = false
  const push = (f: ExternalEventFields) => {
    if (!inWindow(f)) return
    if (events.length >= MAX_EVENTS) {
      truncated = true
      return
    }
    events.push(f)
  }
  const tzidOf = (ev: ICAL.Event) => {
    const p = ev.component.getFirstProperty('dtstart')?.getParameter('tzid')
    return typeof p === 'string' ? p : null
  }

  for (const ev of [...masters.values(), ...orphans]) {
    const tzid = tzidOf(ev)
    if (!ev.isRecurring()) {
      const end = eventEnd(ev.startDate, ev.component.hasProperty('dtend') ? ev.endDate : null, ev.component.hasProperty('duration') ? ev.duration : null)
      const recurrenceId = ev.component.hasProperty('recurrence-id') ? ev.recurrenceId.toString() : ''
      push(fields(ev, ev.startDate, end, tzid, { id: recurrenceId ? `${ev.uid}::${recurrenceId}` : ev.uid, series: null, type: 'singleInstance' }))
      continue
    }
    const it = ev.iterator()
    let count = 0
    for (let next = it.next(); next; next = it.next()) {
      if (next.compare(until) >= 0 || ++count > MAX_OCCURRENCES_PER_SERIES) break
      const details = ev.getOccurrenceDetails(next)
      // Ocorrências que terminam antes da janela são descartadas por push/inWindow.
      if (details.endDate.compare(from) < 0) continue
      const item = details.item
      push(
        fields(item, details.startDate, details.endDate, tzidOf(item) ?? tzid, {
          id: `${ev.uid}::${details.recurrenceId.toString()}`,
          series: ev.uid,
          type: item === ev ? 'occurrence' : 'exception',
        }),
      )
    }
  }
  events.sort((a, b) => a.starts_at.localeCompare(b.starts_at))
  return { name, events, truncated }
}
