import { AlertTriangle, Check, CloudOff, RefreshCw } from 'lucide-react'
import { useSyncStatus } from '@/infrastructure/sync/SyncStatus'

export function useSyncLabel() {
  const { online, phase, pending, failed, conflicts } = useSyncStatus()
  if (!online || phase === 'offline')
    return { tone: 'offline', icon: CloudOff, label: pending ? `Offline · ${pending} pendente(s)` : 'Offline' } as const
  if (conflicts > 0) return { tone: 'warn', icon: AlertTriangle, label: `${conflicts} conflito(s)` } as const
  if (failed > 0 || phase === 'error') return { tone: 'warn', icon: AlertTriangle, label: 'Falha ao sincronizar' } as const
  if (phase === 'syncing' || pending > 0)
    return { tone: 'busy', icon: RefreshCw, label: pending ? `Sincronizando ${pending}` : 'Sincronizando' } as const
  return { tone: 'ok', icon: Check, label: 'Sincronizado' } as const
}
