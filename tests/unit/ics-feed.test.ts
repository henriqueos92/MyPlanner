import { describe, expect, it } from 'vitest'
import { FeedError, normalizeFeedUrl, parseIcs } from '../../supabase/functions/_shared/ics/parse'

// Formato do "Publicar calendário" do Outlook: fuso com nome do Windows e VTIMEZONE.
const OUTLOOK = `BEGIN:VCALENDAR
METHOD:PUBLISH
PRODID:Microsoft Exchange Server 2010
VERSION:2.0
X-WR-CALNAME:Calendário
BEGIN:VTIMEZONE
TZID:E. South America Standard Time
BEGIN:STANDARD
DTSTART:16010101T000000
TZOFFSETFROM:-0300
TZOFFSETTO:-0300
END:STANDARD
END:VTIMEZONE
BEGIN:VEVENT
UID:daily-standup
SUMMARY:Daily do time
DTSTART;TZID=E. South America Standard Time:20261214T093000
DTEND;TZID=E. South America Standard Time:20261214T094500
RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR
EXDATE;TZID=E. South America Standard Time:20261216T093000
X-MICROSOFT-CDO-BUSYSTATUS:BUSY
DESCRIPTION:Entrar: https://teams.microsoft.com/l/meetup-join/abc123 obrigado
END:VEVENT
BEGIN:VEVENT
UID:daily-standup
RECURRENCE-ID;TZID=E. South America Standard Time:20261218T093000
SUMMARY:Daily (remarcada)
DTSTART;TZID=E. South America Standard Time:20261218T110000
DTEND;TZID=E. South America Standard Time:20261218T113000
END:VEVENT
BEGIN:VEVENT
UID:aniversario-ana
SUMMARY:Aniversário da Ana
DTSTART;VALUE=DATE:20200105
DTEND;VALUE=DATE:20200106
RRULE:FREQ=YEARLY
X-MICROSOFT-CDO-BUSYSTATUS:FREE
END:VEVENT
BEGIN:VEVENT
UID:cancelada
SUMMARY:Cancelado: Revisão
STATUS:CANCELLED
DTSTART:20261215T170000Z
DTEND:20261215T180000Z
END:VEVENT
BEGIN:VEVENT
UID:antiga
SUMMARY:Fora da janela
DTSTART:20200101T120000Z
DTEND:20200101T130000Z
END:VEVENT
END:VCALENDAR`

// Google/iCloud às vezes usam TZID IANA sem VTIMEZONE.
const IANA = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:g1
SUMMARY:Dentista
DTSTART;TZID=America/Sao_Paulo:20261221T140000
DTEND;TZID=America/Sao_Paulo:20261221T150000
END:VEVENT
END:VCALENDAR`

const from = new Date('2026-12-14T00:00:00Z')
const to = new Date('2027-01-31T00:00:00Z')

describe('calendário publicado (.ics)', () => {
  const feed = parseIcs(OUTLOOK, from, to)
  const daily = feed.events.filter((e) => e.series_master_id === 'daily-standup')

  it('expande a recorrência respeitando EXDATE e exceções, no fuso certo', () => {
    // 14/12 (seg) às 09:30 de Brasília = 12:30 UTC; 16/12 foi excluída.
    expect(daily[0]).toMatchObject({ title: 'Daily do time', starts_at: '2026-12-14T12:30:00.000Z', ends_at: '2026-12-14T12:45:00.000Z', show_as: 'busy' })
    expect(daily.some((e) => e.starts_at.startsWith('2026-12-16'))).toBe(false)
    const moved = daily.find((e) => e.starts_at.startsWith('2026-12-18'))!
    expect(moved).toMatchObject({ title: 'Daily (remarcada)', starts_at: '2026-12-18T14:00:00.000Z', event_type: 'exception' })
    expect(new Set(daily.map((e) => e.external_event_id)).size).toBe(daily.length)
    expect(daily[0].online_meeting_url).toBe('https://teams.microsoft.com/l/meetup-join/abc123')
  })

  it('aniversário anual vira evento de dia inteiro na janela', () => {
    const bday = feed.events.filter((e) => e.series_master_id === 'aniversario-ana')
    expect(bday).toHaveLength(1)
    expect(bday[0]).toMatchObject({ all_day: true, starts_at: '2027-01-05T00:00:00.000Z', ends_at: '2027-01-06T00:00:00.000Z', show_as: 'free' })
  })

  it('marca cancelados, ignora eventos fora da janela e lê o nome', () => {
    expect(feed.events.find((e) => e.ical_uid === 'cancelada')?.is_cancelled).toBe(true)
    expect(feed.events.some((e) => e.ical_uid === 'antiga')).toBe(false)
    expect(feed.name).toBe('Calendário')
  })

  it('TZID IANA sem VTIMEZONE', () => {
    expect(parseIcs(IANA, from, to).events[0].starts_at).toBe('2026-12-21T17:00:00.000Z')
  })

  it('rejeita conteúdo que não é calendário', () => {
    expect(() => parseIcs('<html>login</html>', from, to)).toThrow(FeedError)
  })
})

describe('link do calendário', () => {
  it('aceita webcal do Outlook e converte para https', () => {
    expect(normalizeFeedUrl(' webcal://outlook.office365.com/owa/calendar/x/y/calendar.ics ')).toBe(
      'https://outlook.office365.com/owa/calendar/x/y/calendar.ics',
    )
  })
  it('recusa hosts fora da lista, http e endereços internos', () => {
    for (const bad of ['http://outlook.office365.com/a.ics', 'https://evil.com/a.ics', 'https://169.254.169.254/latest', 'https://outlook.office365.com.evil.com/a.ics', 'nada'])
      expect(() => normalizeFeedUrl(bad)).toThrow(FeedError)
  })
})
