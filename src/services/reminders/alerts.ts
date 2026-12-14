import type { EventRow, ReminderRow } from '@/infrastructure/supabase/database.types'
import { expandOccurrences } from '@/modules/calendar/lib/occurrences'

export interface DueAlert {
  /** Chave estável para não notificar duas vezes. */
  key: string
  title: string
  body: string
  at: Date
  kind: 'reminder' | 'event'
  reminder?: ReminderRow
  event?: EventRow
}

/** Alertas atrasados há mais que isso não geram notificação (ficam só na lista de atrasados). */
export const ALERT_GRACE_MS = 15 * 60_000
const DAY = 86_400_000

function minutesText(m: number): string {
  if (m === 0) return 'Começa agora'
  if (m < 60) return `Começa em ${m} min`
  if (m < 1440) return `Começa em ${Math.round(m / 60)} h`
  return `Começa em ${Math.round(m / 1440)} dia(s)`
}

/**
 * Calcula os alertas que devem disparar agora: lembretes avulsos e lembretes de
 * eventos (inclusive ocorrências recorrentes). Função pura para facilitar testes.
 */
export function computeDueAlerts(
  reminders: ReminderRow[],
  events: EventRow[],
  now: Date,
  alreadyNotified: Set<string>,
): DueAlert[] {
  const alerts: DueAlert[] = []
  const nowMs = now.getTime()

  for (const r of reminders) {
    if (r.deleted_at || r.completed_at) continue
    const at = new Date(r.remind_at)
    const key = `r:${r.id}:${r.remind_at}`
    if (at.getTime() <= nowMs && nowMs - at.getTime() <= ALERT_GRACE_MS && !alreadyNotified.has(key)) {
      alerts.push({ key, title: r.title, body: r.notes || 'Lembrete', at, kind: 'reminder', reminder: r })
    }
  }

  const withReminders = events.filter((e) => !e.deleted_at && e.reminder_minutes.length > 0)
  if (withReminders.length) {
    const maxLead = Math.max(...withReminders.flatMap((e) => e.reminder_minutes)) * 60_000
    const occurrences = expandOccurrences(withReminders, new Date(nowMs - DAY), new Date(nowMs + maxLead + DAY))
    for (const o of occurrences) {
      for (const minutes of o.event.reminder_minutes) {
        const at = new Date(o.start.getTime() - minutes * 60_000)
        const key = `e:${o.key}:${minutes}`
        if (at.getTime() <= nowMs && nowMs - at.getTime() <= ALERT_GRACE_MS && !alreadyNotified.has(key)) {
          alerts.push({ key, title: o.event.title, body: o.event.location ? `${minutesText(minutes)} · ${o.event.location}` : minutesText(minutes), at, kind: 'event', event: o.event })
        }
      }
    }
  }
  return alerts.sort((a, b) => a.at.getTime() - b.at.getTime())
}

export type NotificationSupport = 'granted' | 'denied' | 'default' | 'unsupported'

export function notificationSupport(): NotificationSupport {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export async function requestNotificationPermission(): Promise<NotificationSupport> {
  if (notificationSupport() === 'unsupported') return 'unsupported'
  return Notification.requestPermission()
}

/** Notificação do sistema (via Service Worker quando disponível — necessário no iOS). */
export async function showSystemNotification(alert: DueAlert): Promise<boolean> {
  if (notificationSupport() !== 'granted') return false
  const options: NotificationOptions = { body: alert.body, tag: alert.key, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) {
      await reg.showNotification(alert.title, options)
      return true
    }
    new Notification(alert.title, options)
    return true
  } catch {
    return false
  }
}
