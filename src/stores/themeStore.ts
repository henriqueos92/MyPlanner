import { create } from 'zustand'
import type { ThemePreference } from '@/infrastructure/supabase/database.types'

const STORAGE_KEY = 'my-planner-theme'

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function resolveTheme(preference: ThemePreference, prefersDark = systemPrefersDark()): 'light' | 'dark' {
  if (preference === 'system') return prefersDark ? 'dark' : 'light'
  return preference
}

function readStored(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    if (v === 'light' || v === 'dark' || v === 'system') return v
  } catch {
    /* modo privado */
  }
  return 'system'
}

export function applyTheme(preference: ThemePreference): void {
  const resolved = resolveTheme(preference)
  const root = document.documentElement
  root.classList.toggle('dark', resolved === 'dark')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#222923' : '#F7F6F2')
}

interface ThemeState {
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
}

export const useThemeStore = create<ThemeState>((set) => ({
  preference: readStored(),
  setPreference: (preference) => {
    try {
      localStorage.setItem(STORAGE_KEY, preference)
    } catch {
      /* ignora */
    }
    applyTheme(preference)
    set({ preference })
  },
}))

/** Mantém o tema "sistema" sincronizado com o iPadOS/macOS. */
export function watchSystemTheme(): () => void {
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => applyTheme(useThemeStore.getState().preference)
  mq.addEventListener('change', onChange)
  applyTheme(useThemeStore.getState().preference)
  return () => mq.removeEventListener('change', onChange)
}
