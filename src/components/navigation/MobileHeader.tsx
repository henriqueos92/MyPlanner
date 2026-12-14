import { SyncIndicator } from './SyncIndicator'
import { UserMenu } from './UserMenu'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'

export function MobileHeader() {
  return (
    <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-border bg-background/95 px-3 pt-safe backdrop-blur md:hidden">
      <div className="min-w-0 flex-1 py-2">
        <WorkspaceSwitcher />
      </div>
      <SyncIndicator compact />
      <div className="w-12">
        <UserMenu align="end" />
      </div>
    </header>
  )
}
