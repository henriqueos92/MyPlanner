import { create } from 'zustand'
import type { ThemePreference } from '@/infrastructure/supabase/database.types'

const STORAGE_KEY = 'my-planner-theme'
const ACCENT_KEY = 'my-planner-accent'

export const ACCENTS = [
  { value: 'terracotta', label: 'Terracota', light: '#9a4d2c', dark: '#e2a882' },
  { value: 'olive', label: 'Sálvia', light: '#536b5b', dark: '#a3b5a5' },
  { value: 'mist', label: 'Azul névoa', light: '#4d6878', dark: '#a9c0cf' },
  { value: 'lavender', label: 'Lavanda', light: '#675d84', dark: '#c1b8d6' },
  { value: 'sand', label: 'Areia', light: '#735f3c', dark: '#d4c3a0' },
  { value: 'rose', label: 'Rosé', light: '#87545a', dark: '#d9b3b3' },
] as const
export type Accent = (typeof ACCENTS)[number]['value']

export const DEFAULT_ACCENT: Accent = 'terracotta'

export function isAccent(v: unknown): v is Accent {
  return ACCENTS.some((a) => a.value === v)
}

/** 'sage' era o padrão antigo (ninguém escolheu): passa a ser a terracota. */
export function normalizeAccent(v: unknown): Accent {
  return isAccent(v) ? v : DEFAULT_ACCENT
}

function readAccent(): Accent {
  try {
    return normalizeAccent(localStorage.getItem(ACCENT_KEY))
  } catch {
    return DEFAULT_ACCENT
  }
}

export function applyAccent(accent: Accent): void {
  if (accent === DEFAULT_ACCENT) document.documentElement.removeAttribute('data-accent')
  else document.documentElement.setAttribute('data-accent', accent)
}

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
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#221C18' : '#F8F3EC')
}

interface ThemeState {
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
  accent: Accent
  setAccent: (accent: Accent) => void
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
  accent: readAccent(),
  setAccent: (accent) => {
    try {
      localStorage.setItem(ACCENT_KEY, accent)
    } catch {
      /* ignora */
    }
    applyAccent(accent)
    set({ accent })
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
