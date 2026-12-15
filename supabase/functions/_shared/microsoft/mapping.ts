// Conversão de eventos da Microsoft Graph para o formato de external_events.

export interface GraphDateTime {
  dateTime: string
  timeZone?: string
}

export interface GraphEvent {
  id: string
  '@removed'?: { reason?: string }
  type?: 'singleInstance' | 'occurrence' | 'exception' | 'seriesMaster'
  seriesMasterId?: string | null
  iCalUId?: string | null
  subject?: string | null
  bodyPreview?: string | null
  location?: { displayName?: string | null } | null
  start?: GraphDateTime
  end?: GraphDateTime
  isAllDay?: boolean
  isCancelled?: boolean
  showAs?: string | null
  originalStartTimeZone?: string | null
  organizer?: { emailAddress?: { name?: string; address?: string } } | null
  attendees?: { emailAddress?: { name?: string; address?: string }; status?: { response?: string }; type?: string }[] | null
  webLink?: string | null
  onlineMeeting?: { joinUrl?: string | null } | null
  changeKey?: string | null
  lastModifiedDateTime?: string | null
}

export interface ExternalEventFields {
  external_event_id: string
  series_master_id: string | null
  ical_uid: string | null
  event_type: string
  title: string
  location: string
  description: string
  starts_at: string
  ends_at: string
  all_day: boolean
  timezone: string
  is_cancelled: boolean
  show_as: string | null
  organizer: { name: string; email: string } | null
  attendees: { name: string; email: string; response: string; type: string }[]
  web_link: string | null
  online_meeting_url: string | null
  change_key: string | null
  original_updated_at: string | null
}

/** "2026-12-15T13:00:00.0000000" (UTC) → ISO com Z. */
export function graphUtcToIso(value: GraphDateTime): string {
  const raw = value.dateTime.replace(/(\.\d{3})\d*$/, '$1')
  const tz = (value.timeZone ?? 'UTC').toUpperCase()
  if (tz !== 'UTC' && tz !== 'COORDINATED UNIVERSAL TIME') {
    throw new Error(`Esperado horário em UTC (Prefer outlook.timezone), recebido ${value.timeZone}`)
  }
  return new Date(/[zZ]|[+-]\d\d:\d\d$/.test(raw) ? raw : `${raw}Z`).toISOString()
}

/**
 * Dia inteiro: a Graph define início/fim à meia-noite do fuso do evento. Ao pedir UTC,
 * a meia-noite pode vir deslocada (ex.: 03:00Z para São Paulo, 15:00Z do dia anterior
 * para Tóquio). Arredondamos para o dia mais próximo e guardamos como data flutuante.
 */
export function allDayToFloating(value: GraphDateTime): string {
  const iso = graphUtcToIso(value)
  const d = new Date(iso)
  const rounded = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + (d.getUTCHours() >= 12 ? 1 : 0)))
  return rounded.toISOString()
}

export function graphEventToFields(e: GraphEvent): ExternalEventFields {
  if (!e.start || !e.end) throw new Error(`Evento ${e.id} sem início/fim`)
  const allDay = !!e.isAllDay
  const starts = allDay ? allDayToFloating(e.start) : graphUtcToIso(e.start)
  let ends = allDay ? allDayToFloating(e.end) : graphUtcToIso(e.end)
  if (ends < starts) ends = starts
  return {
    external_event_id: e.id,
    series_master_id: e.seriesMasterId ?? null,
    ical_uid: e.iCalUId ?? null,
    event_type: e.type ?? 'singleInstance',
    title: (e.subject ?? '').trim() || '(sem título)',
    location: e.location?.displayName ?? '',
    description: (e.bodyPreview ?? '').slice(0, 10000),
    starts_at: starts,
    ends_at: ends,
    all_day: allDay,
    timezone: e.originalStartTimeZone ?? 'UTC',
    is_cancelled: !!e.isCancelled,
    show_as: e.showAs ?? null,
    organizer: e.organizer?.emailAddress
      ? { name: e.organizer.emailAddress.name ?? '', email: e.organizer.emailAddress.address ?? '' }
      : null,
    attendees: (e.attendees ?? []).slice(0, 200).map((a) => ({
      name: a.emailAddress?.name ?? '',
      email: a.emailAddress?.address ?? '',
      response: a.status?.response ?? 'none',
      type: a.type ?? 'required',
    })),
    web_link: e.webLink ?? null,
    online_meeting_url: e.onlineMeeting?.joinUrl ?? null,
    change_key: e.changeKey ?? null,
    original_updated_at: e.lastModifiedDateTime ?? null,
  }
}

/** Paleta de cores do Outlook (calendar.color) aproximada para a identidade Sage. */
export function outlookColorToHex(color: string | null | undefined, hexColor?: string | null): string {
  if (hexColor && /^#[0-9a-f]{6}$/i.test(hexColor)) return hexColor.toUpperCase()
  const map: Record<string, string> = {
    lightBlue: '#BBC9D2',
    lightGreen: '#B9C5A6',
    lightOrange: '#E4C6A5',
    lightGray: '#D7CBAF',
    lightYellow: '#D7CBAF',
    lightTeal: '#A3B5A5',
    lightPink: '#D9C5C0',
    lightBrown: '#D6C5AA',
    lightRed: '#D9C5C0',
    maxColor: '#C8C1D8',
  }
  return map[color ?? ''] ?? '#BBC9D2'
}
