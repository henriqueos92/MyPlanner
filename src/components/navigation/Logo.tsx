import { cn } from '@/lib/utils'

/** Segue o tema escolhido (cor primária e sua cor de texto). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn('size-8', className)} aria-hidden>
      <rect width="64" height="64" rx="16" fill="var(--primary)" />
      <rect x="15" y="18" width="34" height="30" rx="6" fill="none" stroke="var(--primary-foreground)" strokeWidth="3.5" />
      <path d="M15 27h34" stroke="var(--primary-foreground)" strokeWidth="3.5" />
      <path d="M24 13v9M40 13v9" stroke="var(--primary-foreground)" strokeOpacity="0.8" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M25 37.5l4.5 4.5 9-9" fill="none" stroke="var(--primary-foreground)" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function Logo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      {!collapsed && <span className="text-[15px] font-semibold tracking-tight">My Planner</span>}
    </span>
  )
}
