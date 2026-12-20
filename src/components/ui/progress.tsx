import { cn } from '@/lib/utils'

export function Progress({ value, label, color, className }: { value: number; label: string; color?: string; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100)
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className={cn('h-2 w-full overflow-hidden rounded-full bg-surface-secondary', className)}>
      <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%`, ...(color ? { backgroundColor: color } : {}) }} />
    </div>
  )
}
