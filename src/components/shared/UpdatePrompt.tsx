import { useRegisterSW } from 'virtual:pwa-register/react'
import { RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/button'

const UPDATE_CHECK_MS = 60 * 60 * 1000

/** Avisa quando há nova versão do app e permite atualizar sem perder dados. */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setInterval(() => void registration.update().catch(() => undefined), UPDATE_CHECK_MS)
    },
  })

  if (!needRefresh) return null
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-20 z-50 mx-auto flex max-w-md items-center gap-3 rounded-lg border border-border bg-surface p-3 shadow-pop md:bottom-6"
    >
      <RefreshCw className="size-4 shrink-0 text-primary" aria-hidden />
      <p className="flex-1 text-sm">Nova versão disponível.</p>
      <Button size="sm" variant="ghost" onClick={() => setNeedRefresh(false)}>
        Depois
      </Button>
      <Button size="sm" onClick={() => void updateServiceWorker(true)}>
        Atualizar
      </Button>
    </div>
  )
}
