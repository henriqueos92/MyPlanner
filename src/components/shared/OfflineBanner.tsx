import { CloudOff } from 'lucide-react'
import { useSyncStatus } from '@/infrastructure/sync/SyncStatus'

export function OfflineBanner() {
  const online = useSyncStatus((s) => s.online)
  if (online) return null
  return (
    <div role="status" className="flex items-center justify-center gap-2 bg-surface-secondary px-4 py-2 text-xs font-medium text-fg">
      <CloudOff className="size-3.5" aria-hidden />
      Você está offline. Os dados salvos neste dispositivo continuam disponíveis.
    </div>
  )
}
