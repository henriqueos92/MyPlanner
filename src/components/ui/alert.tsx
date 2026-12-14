import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

const tones = {
  error: { icon: AlertCircle, className: 'border-danger/40 bg-danger/10 text-fg [&_svg]:text-danger-strong' },
  success: { icon: CheckCircle2, className: 'border-success/40 bg-success/10 text-fg [&_svg]:text-success' },
  info: { icon: Info, className: 'border-info/40 bg-info/10 text-fg [&_svg]:text-info' },
}

export function Alert({ tone = 'info', children, className }: { tone?: keyof typeof tones; children: ReactNode; className?: string }) {
  const { icon: Icon, className: toneClass } = tones[tone]
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex gap-3 rounded-md border p-3 text-sm', toneClass, className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="flex-1">{children}</div>
    </div>
  )
}
