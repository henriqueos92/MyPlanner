import { create } from 'zustand'

export type CalendarView = 'day' | 'week' | 'month' | 'list'

export interface CalendarPrefs {
  view: CalendarView
  /** Categorias ocultas (filtro de visualização — nada é excluído). */
  hiddenCategoryIds: string[]
  hideUncategorized: boolean
  showTasks: boolean
  weekStartsOn: 0 | 1
}

const DEFAULTS: CalendarPrefs = {
  // iPhone: lista é mais legível que 7 colunas; iPad/desktop: semana.
  view: typeof window !== 'undefined' && window.innerWidth < 768 ? 'list' : 'week',
  hiddenCategoryIds: [],
  hideUncategorized: false,
  showTasks: true,
  weekStartsOn: 0,
}

const key = (userId: string) => `my-planner-calendar:${userId}`

interface State extends CalendarPrefs {
  userId: string | null
  load: (userId: string) => void
  set: (patch: Partial<CalendarPrefs>) => void
  toggleCategory: (id: string) => void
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
      const { view, hiddenCategoryIds, hideUncategorized, showTasks, weekStartsOn } = next
      localStorage.setItem(
        key(next.userId),
        JSON.stringify({ view, hiddenCategoryIds, hideUncategorized, showTasks, weekStartsOn }),
      )
    }
  },
  toggleCategory(id) {
    const hidden = get().hiddenCategoryIds
    get().set({ hiddenCategoryIds: hidden.includes(id) ? hidden.filter((h) => h !== id) : [...hidden, id] })
  },
}))

export function isCategoryVisible(prefs: Pick<CalendarPrefs, 'hiddenCategoryIds' | 'hideUncategorized'>, categoryId: string | null) {
  return categoryId ? !prefs.hiddenCategoryIds.includes(categoryId) : !prefs.hideUncategorized
}
