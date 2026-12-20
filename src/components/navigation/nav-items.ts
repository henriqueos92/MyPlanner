import {
  Bell,
  CalendarDays,
  ChartColumn,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  NotebookPen,
  Settings,
  Users,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** Exibido na barra inferior do iPhone. */
  mobilePrimary?: boolean
}

export const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, mobilePrimary: true },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays, mobilePrimary: true },
  { to: '/tarefas', label: 'Tarefas', icon: CheckSquare, mobilePrimary: true },
  { to: '/cadernos', label: 'Cadernos', icon: NotebookPen, mobilePrimary: true },
  { to: '/projetos', label: 'Projetos', icon: FolderKanban },
  { to: '/lembretes', label: 'Lembretes', icon: Bell },
  { to: '/relatorios', label: 'Relatórios', icon: ChartColumn },
  { to: '/workspaces', label: 'Workspaces', icon: Users },
  { to: '/configuracoes', label: 'Configurações', icon: Settings },
]
