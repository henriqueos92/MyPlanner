import { useEffect, type ReactNode } from 'react'
import { Toaster } from 'sonner'
import { UpdatePrompt } from '@/components/shared/UpdatePrompt'
import { initAuthSession } from '@/modules/auth/session'
import { useThemeStore, watchSystemTheme } from '@/stores/themeStore'

export function Providers({ children }: { children: ReactNode }) {
  const preference = useThemeStore((s) => s.preference)

  useEffect(() => watchSystemTheme(), [])
  useEffect(() => initAuthSession(), [])

  return (
    <>
      {children}
      <UpdatePrompt />
      <Toaster
        position="top-center"
        theme={preference}
        toastOptions={{
          style: {
            background: 'var(--surface)',
            color: 'var(--text-primary)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-md)',
          },
        }}
      />
    </>
  )
}
