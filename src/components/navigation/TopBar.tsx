import { NavLink } from 'react-router'
import { cn } from '@/lib/utils'
import { LogoMark } from './Logo'
import { NAV_ITEMS } from './nav-items'
import { SyncIndicator } from './SyncIndicator'
import { UserMenu } from './UserMenu'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

/**
 * Barra de seções no topo (iPad e desktop), no estilo dos planners digitais:
 * uma fileira de ícones; a seção atual fica destacada em terracota.
 */
export function TopBar() {
  return (
    <header className="sticky top-0 z-30 hidden border-b border-border bg-background/95 pl-safe pt-safe backdrop-blur md:block">
      <div className="flex h-16 items-center gap-2 px-3 lg:px-5">
        <LogoMark className="size-9 shrink-0" />
        <nav aria-label="Principal" className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-1">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === '/'}
              title={label}
              className={({ isActive }) =>
                cn(
                  'flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md px-2.5 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-secondary hover:text-fg',
                  isActive && 'bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground',
                )
              }
            >
              <Icon className="size-5 shrink-0" aria-hidden />
              <span className="sr-only xl:not-sr-only">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="w-44 shrink-0 lg:w-56">
          <WorkspaceSwitcher />
        </div>
        <SyncIndicator compact />
        <div className="w-12 shrink-0">
          <UserMenu align="end" />
        </div>
      </div>
    </header>
  )
}
