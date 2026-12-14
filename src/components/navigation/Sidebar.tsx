import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'
import { Logo } from './Logo'
import { NAV_ITEMS } from './nav-items'
import { SyncIndicator } from './SyncIndicator'
import { UserMenu } from './UserMenu'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

/**
 * Navegação lateral. Em telas médias (iPad em retrato) fica compacta, só com ícones;
 * a partir de `lg` (iPad em paisagem/desktop) exibe rótulos.
 */
export function Sidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface pl-safe pt-safe md:flex md:w-[76px] lg:w-64">
      <div className="flex h-16 items-center justify-center px-4 lg:justify-start">
        <span className="hidden lg:block">
          <Logo />
        </span>
        <span className="lg:hidden">
          <Logo collapsed />
        </span>
      </div>
      <div className="px-3 pb-3">
        <span className="hidden lg:block">
          <WorkspaceSwitcher />
        </span>
        <span className="lg:hidden">
          <WorkspaceSwitcher collapsed />
        </span>
      </div>
      <nav aria-label="Principal" className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            end={to === '/'}
            title={label}
            className={({ isActive }) =>
              cn(
                'flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-secondary hover:text-fg',
                'justify-center lg:justify-start',
                isActive && 'bg-primary-soft/30 text-fg hover:bg-primary-soft/40',
              )
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={cn('size-[18px] shrink-0', isActive && 'text-primary')} aria-hidden />
                <span className="sr-only lg:not-sr-only">{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="flex flex-col gap-2 border-t border-border p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="hidden lg:block">
          <SyncIndicator />
        </div>
        <div className="flex justify-center lg:hidden">
          <SyncIndicator compact />
        </div>
        <UserMenu />
      </div>
    </aside>
  )
}
