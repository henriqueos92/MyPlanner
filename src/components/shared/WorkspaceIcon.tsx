import { createElement } from 'react'
import { Folder } from 'lucide-react'
import { WORKSPACE_ICON_SET } from './workspaceIcons'
import { readableTextOn } from '@/lib/color'
import { cn } from '@/lib/utils'

export function WorkspaceIcon({ icon, color, className }: { icon: string; color: string; className?: string }) {
  return (
    <span
      className={cn('inline-grid size-8 shrink-0 place-items-center rounded-md', className)}
      style={{ backgroundColor: color, color: readableTextOn(color) }}
      aria-hidden
    >
      {createElement(WORKSPACE_ICON_SET[icon]?.icon ?? Folder, { className: 'size-4' })}
    </span>
  )
}
