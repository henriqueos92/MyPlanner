import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import type { CategoryRow, SourceMode } from '@/infrastructure/supabase/database.types'
import { NativeSelect } from '@/components/ui/select'
import { isSourceVisible, SOURCE_MODE_LABEL, type CalendarSource } from '../lib/sources'
import { Link } from 'react-router'
import { useCalendarPrefs } from '@/stores/calendarPrefsStore'

interface Props {
  categories: CategoryRow[]
  sources: CalendarSource[]
  onManageCategories: () => void
}

export function CalendarFilters({ categories, sources, onManageCategories }: Props) {
  const prefs = useCalendarPrefs()
  const activeFilters = prefs.hiddenCategoryIds.length + (prefs.hideUncategorized ? 1 : 0) + (prefs.sourceMode !== 'all' ? 1 : 0)
  const hasOutlook = sources.some((s) => s.kind === 'outlook')
  const hasPersonal = sources.some((s) => s.accountKind === 'personal')
  const hasWork = sources.some((s) => s.accountKind === 'work')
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
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-fg-muted">Agendas exibidas</p>
          {hasOutlook && (
            <NativeSelect
              aria-label="Filtro de agendas"
              value={prefs.sourceMode}
              onChange={(e) => prefs.set({ sourceMode: e.target.value as SourceMode })}
              className="h-10"
            >
              {(Object.keys(SOURCE_MODE_LABEL) as SourceMode[])
                .filter((m) => (m !== 'personal' || hasPersonal) && (m !== 'work' || hasWork))
                .map((m) => (
                  <option key={m} value={m}>
                    {SOURCE_MODE_LABEL[m]}
                  </option>
                ))}
            </NativeSelect>
          )}
          <ul className="flex flex-col">
            {sources.map((s) => (
              <li key={s.id}>
                <label className="flex items-center text-sm">
                  <Checkbox
                    checked={isSourceVisible(prefs.sourceMode, prefs.hiddenSourceIds, s)}
                    onChange={() => prefs.toggleSource(s.id, sources)}
                    color={s.color}
                    className="-ml-3"
                    disabled={sources.length < 2}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{s.label}</span>
                    <span className="block truncate text-xs text-fg-muted">{s.sublabel}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <Link to="/configuracoes/contas" className="text-sm font-medium text-primary hover:underline">
            {hasOutlook ? 'Gerenciar contas conectadas' : 'Conectar Outlook'}
          </Link>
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
