import { useSyncLabel } from './useSyncLabel'
import { cn } from '@/lib/utils'

export function SyncIndicator({ compact = false }: { compact?: boolean }) {
  const { tone, icon: Icon, label } = useSyncLabel()
  return (
    <span
      role="status"
      aria-live="polite"
      title={label}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium',
        tone === 'ok' && 'text-fg-muted',
        tone === 'busy' && 'bg-info/15 text-fg',
        tone === 'offline' && 'bg-surface-secondary text-fg',
        tone === 'warn' && 'bg-warning/20 text-fg',
      )}
    >
      <Icon className={cn('size-3.5', tone === 'busy' && 'animate-spin', tone === 'ok' && 'text-success')} aria-hidden />
      <span className={cn(compact && 'sr-only')}>{label}</span>
    </span>
  )
}
