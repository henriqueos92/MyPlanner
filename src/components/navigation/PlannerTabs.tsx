import { House } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { useNow } from '@/hooks/useNow'
import { cn } from '@/lib/utils'
import { agendaHref, DATE_PARAM, parseDateParam, parseView, VIEW_PARAM } from '@/modules/calendar/lib/agendaUrl'

const MONTH_TABS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'] as const
const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/**
 * Abas laterais do planner (iPad em retrato e paisagem, desktop): anos e meses.
 * Tocar num mês abre a agenda daquele mês; tocar num ano abre a visão anual.
 */
export function PlannerTabs() {
  const location = useLocation()
  const [params] = useSearchParams()
  const now = useNow(3_600_000)
  const onAgenda = location.pathname === '/agenda'
  const cursor = (onAgenda && parseDateParam(params.get(DATE_PARAM))) || now
  const view = onAgenda ? parseView(params.get(VIEW_PARAM)) : null
  const year = cursor.getFullYear()
  const years = [year - 1, year, year + 1]
  const activeMonth = onAgenda && view !== 'year' ? cursor.getMonth() : null

  const tab =
    'flex min-h-11 flex-1 items-center justify-center rounded-r-lg text-[13px] font-semibold tracking-[0.18em] transition-[width,filter] [writing-mode:vertical-rl] hover:brightness-95 focus-visible:z-10'

  return (
    <nav
      aria-label="Anos e meses"
      className="sticky top-[calc(4rem+env(safe-area-inset-top))] hidden h-[calc(100dvh-4rem-env(safe-area-inset-top))] w-12 shrink-0 flex-col gap-px py-3 pr-safe md:flex"
    >
      <Link
        to="/"
        title="Início"
        className="mb-1 flex h-11 w-10 items-center justify-center rounded-r-lg bg-surface-secondary text-fg-muted hover:text-fg"
      >
        <House className="size-[18px]" aria-hidden />
        <span className="sr-only">Início</span>
      </Link>
      {years.map((y) => {
        const active = onAgenda && view === 'year' && y === year
        return (
          <Link
            key={y}
            to={agendaHref('year', new Date(y, 0, 1, 12))}
            aria-current={active ? 'page' : undefined}
            aria-label={`Ano de ${y}`}
            className={cn(tab, 'max-h-20 w-10', y === year ? 'bg-[var(--tab-year)] text-[var(--tab-ink)]' : 'bg-surface-secondary text-fg-muted', active && 'w-12 shadow-soft')}
          >
            {y}
          </Link>
        )
      })}
      <div className="h-2 shrink-0" />
      {MONTH_TABS.map((label, m) => {
        const active = activeMonth === m
        return (
          <Link
            key={label}
            to={agendaHref('month', new Date(year, m, 1, 12))}
            aria-current={active ? 'page' : undefined}
            style={{ background: `var(--tab-${m + 1})` }}
            className={cn(tab, 'w-10 text-[var(--tab-ink)]', active && 'w-12 shadow-soft')}
          >
            {label}
            <span className="sr-only"> — {MONTH_NAMES[m]} de {year}</span>
          </Link>
        )
      })}
    </nav>
  )
}
