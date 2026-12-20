import { create } from 'zustand'
import type { SourceMode } from '@/infrastructure/supabase/database.types'
import { isSourceVisible, type CalendarSource } from '@/modules/calendar/lib/sources'

export type CalendarView = 'day' | 'week' | 'month' | 'year' | 'list'

export interface CalendarPrefs {
  view: CalendarView
  /** Categorias ocultas (filtro de visualização — nada é excluído). */
  hiddenCategoryIds: string[]
  hideUncategorized: boolean
  showTasks: boolean
  weekStartsOn: 0 | 1
  /** Filtro de origens (My Planner, Outlook pessoal, corporativo...). */
  sourceMode: SourceMode
  hiddenSourceIds: string[]
}

const DEFAULTS: CalendarPrefs = {
  // iPhone: lista é mais legível que 7 colunas; iPad/desktop: semana.
  view: typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'week',
  hiddenCategoryIds: [],
  hideUncategorized: false,
  showTasks: true,
  weekStartsOn: 0,
  sourceMode: 'all',
  hiddenSourceIds: [],
}

const key = (userId: string) => `my-planner-calendar:${userId}`

interface State extends CalendarPrefs {
  userId: string | null
  load: (userId: string) => void
  set: (patch: Partial<CalendarPrefs>) => void
  toggleCategory: (id: string) => void
  toggleSource: (id: string, sources: Pick<CalendarSource, 'id' | 'kind' | 'accountKind'>[]) => void
  /** Chamado quando o filtro de origens muda (persistência no servidor). */
  onSourcesChange?: (prefs: { source_mode: SourceMode; hidden_source_ids: string[] }) => void
}

/** Preferências da agenda, persistidas por usuário neste dispositivo. */
export const useCalendarPrefs = create<State>((set, get) => ({
  ...DEFAULTS,
  userId: null,
  load(userId) {
    let stored: Partial<CalendarPrefs> = {}
    try {
      stored = JSON.parse(localStorage.getItem(key(userId)) ?? '{}')
    } catch {
      /* ignora */
    }
    set({ ...DEFAULTS, ...stored, userId })
  },
  set(patch) {
    const next = { ...get(), ...patch }
    set(patch)
    if (next.userId) {
      const { view, hiddenCategoryIds, hideUncategorized, showTasks, weekStartsOn, sourceMode, hiddenSourceIds } = next
      localStorage.setItem(
        key(next.userId),
        JSON.stringify({ view, hiddenCategoryIds, hideUncategorized, showTasks, weekStartsOn, sourceMode, hiddenSourceIds }),
      )
    }
    if ('sourceMode' in patch || 'hiddenSourceIds' in patch) {
      next.onSourcesChange?.({ source_mode: next.sourceMode, hidden_source_ids: next.hiddenSourceIds })
    }
  },
  toggleSource(id, sources) {
    // Ao marcar/desmarcar uma origem, o filtro passa a ser personalizado (preservando o que estava visível).
    const { sourceMode, hiddenSourceIds } = get()
    const base = sources.filter((s) => !isSourceVisible(sourceMode, hiddenSourceIds, s)).map((s) => s.id)
    const hidden = base.includes(id) ? base.filter((h) => h !== id) : [...base, id]
    get().set({ sourceMode: 'custom', hiddenSourceIds: hidden })
  },
  toggleCategory(id) {
    const hidden = get().hiddenCategoryIds
    get().set({ hiddenCategoryIds: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] })
  },
}))

export function isCategoryVisible(prefs: Pick<CalendarPrefs, 'hiddenCategoryIds' | 'hideUncategorized'>, categoryId: string | null) {
  return categoryId ? !prefs.hiddenCategoryIds.includes(categoryId) : !prefs.hideUncategorized
}

