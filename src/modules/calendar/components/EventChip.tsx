import { CloudUpload, Repeat } from 'lucide-react'
import type { CategoryRow } from '@/infrastructure/supabase/database.types'
import { cn } from '@/lib/utils'
import { eventColor, tint } from '../lib/colors'
import type { Occurrence } from '../lib/occurrences'
import { formatTime } from '../lib/time'

interface Props {
  occurrence: Occurrence
  categories: Map<string, CategoryRow>
  pending?: boolean
  onSelect: (o: Occurrence) => void
  compact?: boolean
  className?: string
}

/** Evento em formato de linha (mês, lista, dia inteiro). */
export function EventChip({ occurrence: o, categories, pending, onSelect, compact, className }: Props) {
  const color = eventColor(o.event, categories)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onSelect(o)
      }}
      className={cn(
        'flex w-full min-w-0 items-center gap-1.5 rounded-[6px] border-l-[3px] px-1.5 text-left text-xs leading-tight text-fg transition-[filter] hover:brightness-95',
        compact ? 'min-h-6 py-0.5' : 'min-h-9 py-1.5',
        className,
      )}
      style={{ borderLeftColor: color, backgroundColor: tint(color, o.allDay ? 0.45 : 0.3) }}
      title={o.event.title}
    >
      {!o.allDay && <span className="shrink-0 tabular-nums text-fg-muted">{formatTime(o.start)}</span>}
      <span className="min-w-0 flex-1 truncate font-medium">{o.event.title}</span>
      {o.recurring && <Repeat className="size-3 shrink-0 text-fg-muted" aria-label="Recorrente" />}
      {pending && <CloudUpload className="size-3 shrink-0 text-fg-muted" aria-label="Aguardando sincronização" />}
    </button>
  )
}
