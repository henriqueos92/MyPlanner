import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/app/App'
import { ConfigError } from '@/app/ConfigError'
import { envResult } from '@/lib/env'
import { applyTheme, useThemeStore } from '@/stores/themeStore'
import '@/styles/index.css'

applyTheme(useThemeStore.getState().preference)

createRoot(document.getElementById('root')!).render(
  <StrictMode>{envResult.ok ? <App /> : <ConfigError issues={envResult.issues} />}</StrictMode>,
)
