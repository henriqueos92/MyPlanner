import { Check } from 'lucide-react'
import { forwardRef, type InputHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  color?: string
}

/** Checkbox nativo acessível, com área de toque de 44px. */
export const Checkbox = forwardRef<HTMLInputElement, Props>(({ className, color, style, ...props }, ref) => (
  <span className={cn('relative inline-grid size-11 shrink-0 place-items-center', className)}>
    <input
      ref={ref}
      type="checkbox"
      className="peer absolute inset-0 cursor-pointer appearance-none rounded-md opacity-0"
      {...props}
    />
    <span
      aria-hidden
      className="pointer-events-none grid size-5 place-items-center rounded-[6px] border-2 border-fg-subtle bg-surface transition-colors peer-checked:border-transparent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring [&>svg]:opacity-0 peer-checked:[&>svg]:opacity-100"
      style={{ ...style, ...(props.checked ? { backgroundColor: color ?? 'var(--primary)' } : {}) }}
    >
      <Check className="size-3.5 text-primary-foreground" strokeWidth={3} />
    </span>
  </span>
))
Checkbox.displayName = 'Checkbox'
