import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import type { CategoryRow } from '@/infrastructure/supabase/database.types'
import { useCalendarPrefs } from '@/stores/calendarPrefsStore'
import { PLANNER_COLOR } from '../lib/colors'

interface Props {
  categories: CategoryRow[]
  onManageCategories: () => void
}

export function CalendarFilters({ categories, onManageCategories }: Props) {
  const prefs = useCalendarPrefs()
  const activeFilters = prefs.hiddenCategoryIds.length + (prefs.hideUncategorized ? 1 : 0)
  const eventCategories = categories.filter((c) => c.kind !== 'task')

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="md" aria-label="Filtros da agenda">
          <SlidersHorizontal />
          <span className="hidden sm:inline">Filtros</span>
          {activeFilters > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] text-primary-foreground">
              {activeFilters}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="flex flex-col gap-3">
        <div>
          <p className="mb-1 text-xs font-medium text-fg-muted">Agendas</p>
          <p className="flex items-center gap-2 text-sm">
            <span className="size-3 rounded-full" style={{ backgroundColor: PLANNER_COLOR }} aria-hidden /> My Planner
          </p>
          <p className="mt-1 text-xs text-fg-muted">Contas Outlook poderão ser conectadas na Etapa 4.</p>
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-fg-muted">Categorias exibidas</p>
          <ul className="flex flex-col">
            {eventCategories.map((c) => (
              <li key={c.id}>
                <label className="flex items-center text-sm">
                  <Checkbox
                    checked={!prefs.hiddenCategoryIds.includes(c.id)}
                    onChange={() => prefs.toggleCategory(c.id)}
                    color={c.color}
                    className="-ml-3"
                  />
                  {c.name}
                </label>
              </li>
            ))}
            <li>
              <label className="flex items-center text-sm">
                <Checkbox
                  checked={!prefs.hideUncategorized}
                  onChange={() => prefs.set({ hideUncategorized: !prefs.hideUncategorized })}
                  className="-ml-3"
                />
                Sem categoria
              </label>
            </li>
          </ul>
          <Button variant="link" size="sm" className="mt-1" onClick={onManageCategories}>
            Gerenciar categorias
          </Button>
        </div>
        <label className="flex items-center justify-between text-sm">
          Mostrar tarefas com prazo
          <Switch checked={prefs.showTasks} onCheckedChange={(v) => prefs.set({ showTasks: v })} />
        </label>
        <label className="flex items-center justify-between text-sm">
          Semana começa na segunda
          <Switch checked={prefs.weekStartsOn === 1} onCheckedChange={(v) => prefs.set({ weekStartsOn: v ? 1 : 0 })} />
        </label>
      </PopoverContent>
    </Popover>
  )
}
