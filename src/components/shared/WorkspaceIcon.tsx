import { createElement } from 'react'
import { BookOpen, Briefcase, Folder, Heart, Home, Star, Target, User, Users, type LucideIcon } from 'lucide-react'
import { readableTextOn } from '@/lib/color'
import { cn } from '@/lib/utils'

const ICONS: Record<string, LucideIcon> = {
  briefcase: Briefcase,
  users: Users,
  home: Home,
  heart: Heart,
  'book-open': BookOpen,
  star: Star,
  folder: Folder,
  target: Target,
  user: User,
}

export function WorkspaceIcon({ icon, color, className }: { icon: string; color: string; className?: string }) {
  return (
    <span
      className={cn('inline-grid size-8 shrink-0 place-items-center rounded-md', className)}
      style={{ backgroundColor: color, color: readableTextOn(color) }}
      aria-hidden
    >
      {createElement(ICONS[icon] ?? Folder, { className: 'size-4' })}
    </span>
  )
}
