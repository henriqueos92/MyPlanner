import { AlertCircle } from 'lucide-react'
import { Outlet } from 'react-router'
import { MobileHeader } from '@/components/navigation/MobileHeader'
import { MobileNav } from '@/components/navigation/MobileNav'
import { Sidebar } from '@/components/navigation/Sidebar'
import { OfflineBanner } from '@/components/shared/OfflineBanner'
import { Button } from '@/components/ui/button'
import { EmptyState, FullPageSpinner } from '@/components/ui/states'
import { useAuthStore } from '@/stores/authStore'
import { useWorkspaceStore } from '@/stores/workspaceStore'
import { useReminderScheduler } from '@/modules/reminders/useReminderScheduler'

export function AppLayout() {
  const userId = useAuthStore((s) => s.user?.id)
  const { status, error, load } = useWorkspaceStore()
  useReminderScheduler(status === 'ready')

  let content = <Outlet />
  if (status === 'loading' || status === 'idle') content = <FullPageSpinner />
  if (status === 'error')
    content = (
      <EmptyState
        icon={AlertCircle}
        title="Não foi possível carregar seus workspaces"
        description={error ?? 'Verifique sua conexão e tente novamente.'}
        action={userId && <Button onClick={() => void load(userId)}>Tentar novamente</Button>}
      />
    )

  return (
    <div className="flex min-h-dvh pr-safe">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileHeader />
        <OfflineBanner />
        <main id="conteudo" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-28 pt-6 sm:px-6 md:pb-10 lg:px-10 lg:pt-10">
          {content}
        </main>
      </div>
      <MobileNav />
    </div>
  )
}
