import { create } from 'zustand'
import type { ThemePreference } from '@/infrastructure/supabase/database.types'

const STORAGE_KEY = 'my-planner-theme'
const ACCENT_KEY = 'my-planner-accent'

/**
 * Temas do planner: cada um tem uma capa (tela de abertura) e uma paleta clara/escura
 * definida em styles/index.css ([data-theme]). O valor é salvo em planner_settings.accent.
 */
export const ACCENTS = [
  { value: 'terracotta', label: 'Terracota', description: 'Creme, terracota e dourado', light: '#9a4d2c', dark: '#e2a882', paper: '#F8F3EC', night: '#221C18' },
  { value: 'aurora', label: 'Aurora', description: 'Azul-marinho, turquesa e magenta', light: '#1f3d6b', dark: '#8fb4e8', paper: '#F3F2F8', night: '#141B2E' },
  { value: 'bordo', label: 'Bordô', description: 'Vinho, esmeralda e dourado', light: '#7d1f37', dark: '#e59aae', paper: '#F8F1F0', night: '#1F1417' },
  { value: 'rose', label: 'Rosé', description: 'Rosa, malva e dourado', light: '#8a4560', dark: '#e8a9c0', paper: '#FBF3F4', night: '#221A1E' },
  { value: 'noite', label: 'Noite', description: 'Azul profundo, violeta e dourado', light: '#33418f', dark: '#a9b4f0', paper: '#F1F3F9', night: '#14162A' },
] as const
export type Accent = (typeof ACCENTS)[number]['value']

export const DEFAULT_ACCENT: Accent = 'terracotta'

export function isAccent(v: unknown): v is Accent {
  return ACCENTS.some((a) => a.value === v)
}

/** Valores antigos (sage, olive, mist, lavender, sand) passam para a terracota. */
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

export function coverUrl(accent: Accent, thumb = false): string {
  return `/covers/${accent}${thumb ? '-thumb' : ''}.webp`
}

export function applyAccent(accent: Accent): void {
  const root = document.documentElement
  root.removeAttribute('data-accent')
  if (accent === DEFAULT_ACCENT) root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', accent)
  applyThemeColor()
}

/** Cor da barra de status do iPad/iPhone acompanha o tema e o modo claro/escuro. */
function applyThemeColor(): void {
  const theme = ACCENTS.find((a) => a.value === (document.documentElement.getAttribute('data-theme') ?? DEFAULT_ACCENT)) ?? ACCENTS[0]
  const dark = document.documentElement.classList.contains('dark')
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? theme.night : theme.paper)
}

const COVER_KEY = 'my-planner-cover'

/** Mostrar a capa ao abrir o app (padrão: sim). */
function readShowCover(): boolean {
  try {
    return localStorage.getItem(COVER_KEY) !== 'off'
  } catch {
    return true
  }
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
  applyThemeColor()
}

interface ThemeState {
  preference: ThemePreference
  setPreference: (preference: ThemePreference) => void
  accent: Accent
  setAccent: (accent: Accent) => void
  showCover: boolean
  setShowCover: (show: boolean) => void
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
  showCover: readShowCover(),
  setShowCover: (showCover) => {
    try {
      localStorage.setItem(COVER_KEY, showCover ? 'on' : 'off')
    } catch {
      /* ignora */
    }
    set({ showCover })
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
