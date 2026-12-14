import { MoreHorizontal } from 'lucide-react'
import { useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'
import { NAV_ITEMS } from './nav-items'

const primary = NAV_ITEMS.filter((i) => i.mobilePrimary)
const secondary = NAV_ITEMS.filter((i) => !i.mobilePrimary)

/** Barra inferior para iPhone (telas < 768px). */
export function MobileNav() {
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const moreActive = secondary.some((i) => location.pathname.startsWith(i.to))

  const itemClass = (active: boolean) =>
    cn(
      'flex min-h-12 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium text-fg-muted',
      active && 'text-primary',
    )

  return (
    <>
      <nav
        aria-label="Principal"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface/95 pb-safe pl-safe pr-safe backdrop-blur md:hidden"
      >
        {primary.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => itemClass(isActive)}>
            <Icon className="size-5" aria-hidden />
            {label}
          </NavLink>
        ))}
        <button type="button" className={itemClass(moreActive)} onClick={() => setMoreOpen(true)}>
          <MoreHorizontal className="size-5" aria-hidden />
          Mais
        </button>
      </nav>
      <Dialog open={moreOpen} onOpenChange={setMoreOpen}>
        <DialogContent title="Mais">
          <div className="grid grid-cols-2 gap-2">
            {secondary.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-20 flex-col items-center justify-center gap-2 rounded-lg border border-border text-sm font-medium',
                    isActive && 'border-primary bg-primary-soft/20',
                  )
                }
              >
                <Icon className="size-5 text-primary" aria-hidden />
                {label}
              </NavLink>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  )
}
