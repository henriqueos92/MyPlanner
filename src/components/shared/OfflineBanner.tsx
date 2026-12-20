import { CloudOff, Loader2 } from 'lucide-react'
import { useSyncStatus } from '@/infrastructure/sync/SyncStatus'

export function OfflineBanner() {
  const online = useSyncStatus((s) => s.online)
  const initialSync = useSyncStatus((s) => s.initialSync)
  if (online && initialSync) {
    return (
      <div role="status" className="flex items-center justify-center gap-2 bg-info/15 px-4 py-2 text-xs font-medium text-fg">
        <Loader2 className="size-3.5 animate-spin" aria-hidden />
        Preparando seus dados neste dispositivo para uso offline…
      </div>
    )
  }
  if (online) return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-surface-secondary px-4 py-2 text-xs font-medium text-fg">
      <CloudOff className="size-3.5" aria-hidden />
      Você está offline. Os dados salvos neste dispositivo continuam disponíveis.
    </div>
  )
}
