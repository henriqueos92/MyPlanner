import { LogOut, Moon, Settings, Sun, SunMoon } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useSignOut } from '@/modules/auth/useSignOut'
import { useAuthStore } from '@/stores/authStore'
import { useThemeStore } from '@/stores/themeStore'
import { cn } from '@/lib/utils'

export function UserMenu({ align = 'start' }: { align?: 'start' | 'end' }) {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const { preference, setPreference } = useThemeStore()
  const { requestSignOut, dialog } = useSignOut()
  const name = (user?.user_metadata?.full_name as string | undefined) || user?.email || 'Conta'

  const nextTheme = preference === 'light' ? 'dark' : preference === 'dark' ? 'system' : 'light'
  const ThemeIcon = preference === 'light' ? Sun : preference === 'dark' ? Moon : SunMoon
  const themeLabel = { light: 'Tema: claro', dark: 'Tema: escuro', system: 'Tema: sistema' }[preference]

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="flex min-h-11 w-full items-center justify-center gap-2.5 rounded-md p-1.5 text-left outline-none hover:bg-surface-secondary data-[state=open]:bg-surface-secondary lg:justify-start"
        >
          <Avatar name={name} />
          <span className="sr-only">Menu da conta</span>
          <span className={cn('hidden min-w-0 flex-1 flex-col lg:flex', align === 'end' && 'lg:hidden')}>
            <span className="truncate text-sm font-medium">{name}</span>
            <span className="truncate text-xs text-fg-muted">{user?.email}</span>
          </span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} side={align === 'end' ? 'bottom' : 'top'}>
          <DropdownMenuLabel className="truncate">{user?.email}</DropdownMenuLabel>
          <DropdownMenuItem
            onSelect={(e) => {
              e.preventDefault()
              setPreference(nextTheme)
            }}
          >
            <ThemeIcon /> {themeLabel}
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate('/configuracoes')}>
            <Settings /> Configurações
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void requestSignOut()}>
            <LogOut /> Sair
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog}
    </>
  )
}
