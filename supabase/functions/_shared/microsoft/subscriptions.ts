// Assinaturas de notificação (webhooks). Notificações só disparam uma sincronização
// incremental — a fonte de verdade continua sendo o Delta Query.

import { safeEqual } from './crypto.ts'
import type { GraphClient } from './graph.ts'

/** Eventos do Outlook: máximo ~4230 minutos. Usamos 2,5 dias e renovamos antes. */
export const SUBSCRIPTION_MINUTES = 3600

export function subscriptionExpiry(now = new Date()): string {
  return new Date(now.getTime() + SUBSCRIPTION_MINUTES * 60_000).toISOString()
}

export async function createSubscription(
  graph: GraphClient,
  p: { externalCalendarId: string; notificationUrl: string; clientState: string; now?: Date },
): Promise<{ id: string; expirationDateTime: string }> {
  const { data } = await graph.request<{ id: string; expirationDateTime: string }>('/subscriptions', {
    method: 'POST',
    body: {
      changeType: 'created,updated,deleted',
      notificationUrl: p.notificationUrl,
      resource: `/me/calendars/${p.externalCalendarId}/events`,
      expirationDateTime: subscriptionExpiry(p.now),
      clientState: p.clientState,
    },
  })
  return data!
}

export async function renewSubscription(graph: GraphClient, id: string, now = new Date()) {
  const { data } = await graph.request<{ id: string; expirationDateTime: string }>(`/subscriptions/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { expirationDateTime: subscriptionExpiry(now) },
  })
  return data!
}

export async function deleteSubscription(graph: GraphClient, id: string): Promise<void> {
  try {
    await graph.request(`/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' })
  } catch {
    // assinatura já expirada/removida: ignorar
  }
}

export interface ChangeNotification {
  subscriptionId: string
  clientState?: string
  changeType?: string
  resource?: string
}

/**
 * Filtra notificações autênticas (clientState conferido em tempo constante) e
 * retorna os calendários que precisam de sincronização.
 */
export async function verifiedCalendarsFromNotifications(
  body: { value?: ChangeNotification[] },
  lookup: (subscriptionId: string) => Promise<{ calendarId: string; clientState: string } | null>,
): Promise<string[]> {
  const calendars = new Set<string>()
  for (const n of body.value ?? []) {
    if (!n.subscriptionId || !n.clientState) continue
    const known = await lookup(n.subscriptionId)
    if (known && safeEqual(known.clientState, n.clientState)) calendars.add(known.calendarId)
  }
  return [...calendars]
}
