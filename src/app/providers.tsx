import { useEffect, type ReactNode } from 'react'
import { Toaster, toast } from 'sonner'
import { UpdatePrompt } from '@/components/shared/UpdatePrompt'
import { initAuthSession } from '@/modules/auth/session'
import { useThemeStore, watchSystemTheme } from '@/stores/themeStore'

export function Providers({ children }: { children: ReactNode }) {
  const preference = useThemeStore((s) => s.preference)

  useEffect(() => watchSystemTheme(), [])
  useEffect(() => {
    const onOutdated = () =>
      toast('O My Planner foi atualizado em outra aba.', {
        description: 'Recarregue esta aba para continuar com segurança. Seus dados estão salvos.',
        duration: Infinity,
        action: { label: 'Recarregar', onClick: () => window.location.reload() },
      })
    window.addEventListener('my-planner:db-outdated', onOutdated)
    return () => window.removeEventListener('my-planner:db-outdated', onOutdated)
  }, [])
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
