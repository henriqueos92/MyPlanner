import type { CategoryRow, EventRow } from '@/infrastructure/supabase/database.types'

/** Cor padrão de eventos do My Planner (Muted Beige). */
export const PLANNER_COLOR = '#D6C5AA'

export function eventColor(event: Pick<EventRow, 'color' | 'category_id'>, categories: Map<string, CategoryRow>): string {
  if (event.color) return event.color
  if (event.category_id) return categories.get(event.category_id)?.color ?? PLANNER_COLOR
  return PLANNER_COLOR
}

/** Fundo translúcido a partir de uma cor hex. */
export function tint(hex: string, alpha = 0.35): string {
  const n = parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha})`
}
