import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { getLocalDb, hasLocalDb } from '@/infrastructure/database/local-db'
import { deviceTimeZone } from '@/modules/calendar/lib/time'
import { computeDueAlerts, showSystemNotification } from '@/services/reminders/alerts'
import { reminderService } from '@/services/reminders/reminderService'

const TICK_MS = 30_000
const NOTIFIED_KEY = 'notified-alerts'
const KEEP_MS = 3 * 86_400_000

/**
 * Verifica lembretes enquanto o app está aberto. Mostra um aviso dentro do app
 * (sempre) e uma notificação do sistema (quando permitida). Não depende de push:
 * no iPadOS não há execução em segundo plano.
 */
export function useReminderScheduler(enabled: boolean): void {
  const running = useRef(false)

  useEffect(() => {
    if (!enabled) return
    async function tick() {
      if (running.current || !hasLocalDb()) return
      running.current = true
      try {
        const db = getLocalDb()
        const stored = ((await db.meta.get(NOTIFIED_KEY))?.value as Record<string, number> | undefined) ?? {}
        const now = new Date()
        const [reminders, events] = await Promise.all([db.reminders.toArray(), db.events.toArray()])
        const alerts = computeDueAlerts(reminders, events, now, new Set(Object.keys(stored)))
        for (const alert of alerts) {
          stored[alert.key] = now.getTime()
          const system = document.visibilityState === 'hidden' ? await showSystemNotification(alert) : false
          if (!system) {
            toast(alert.title, {
              description: alert.body,
              duration: 15_000,
              action: alert.reminder
                ? { label: 'Concluir', onClick: () => void reminderService.complete(alert.reminder!, deviceTimeZone()) }
                : undefined,
              cancel: alert.reminder
                ? { label: 'Adiar 10 min', onClick: () => void reminderService.snooze(alert.reminder!, 10) }
                : undefined,
            })
          }
        }
        for (const [k, t] of Object.entries(stored)) if (now.getTime() - t > KEEP_MS) delete stored[k]
        if (alerts.length) await db.meta.put({ key: NOTIFIED_KEY, value: stored })
      } finally {
        running.current = false
      }
    }
    void tick()
    const id = window.setInterval(() => void tick(), TICK_MS)
    const onVisible = () => document.visibilityState === 'visible' && void tick()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [enabled])
}
