import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { Bell, CloudUpload, ExternalLink, Lock, MapPin, Pencil, Repeat, Tag, Trash2, Users, Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog'
import type { CategoryRow } from '@/infrastructure/supabase/database.types'
import { eventColor } from '../lib/colors'
import type { Occurrence } from '../lib/occurrences'
import { externalOf } from '../lib/sources'
import { describeRecurrence, rruleToSpec } from '../lib/recurrence'
import { reminderLabel } from '../lib/reminderPresets'
import { formatTimeRange } from '../lib/time'

interface Props {
  occurrence: Occurrence | null
  onOpenChange: (open: boolean) => void
  categories: Map<string, CategoryRow>
  workspaceName: string
  pending: boolean
  canEdit: boolean
  onEdit: () => void
  onDelete: () => void
}

function whenText(o: Occurrence): string {
  const day = (d: Date) => format(d, "EEEE, d 'de' MMMM", { locale: ptBR })
  if (o.allDay) {
    const last = new Date(o.end.getTime() - 86_400_000)
    return last.toDateString() === o.start.toDateString() ? `${day(o.start)} · dia inteiro` : `${day(o.start)} – ${day(last)}`
  }
  return o.start.toDateString() === o.end.toDateString()
    ? `${day(o.start)} · ${formatTimeRange(o.start, o.end)}`
    : `${day(o.start)} ${format(o.start, 'HH:mm')} – ${day(o.end)} ${format(o.end, 'HH:mm')}`
}

export function EventDetailsDialog({ occurrence: o, onOpenChange, categories, workspaceName, pending, canEdit, onEdit, onDelete }: Props) {
  if (!o) return null
  const e = o.event
  const external = externalOf(o)
  const category = e.category_id ? categories.get(e.category_id) : undefined
  const editable = external ? external.source.canEdit && !external.row.external_event_id.startsWith('pending:') : canEdit
  const holiday = external?.source.kind === 'holiday'
  const origin = holiday
    ? 'Feriados nacionais · Brasil'
    : external
      ? `Outlook · ${external.source.label} · ${external.source.sublabel}`
      : `My Planner · ${workspaceName}`
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent title={e.title} description={<span className="first-letter:uppercase">{whenText(o)}</span>}>
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="size-3 rounded-full" style={{ backgroundColor: eventColor(e, categories) }} aria-hidden />
            <span className="text-fg-muted">
              Origem: <span className="font-medium text-fg">{origin}</span>
            </span>
          </div>
          {external && !external.source.canEdit && (
            <p className="flex items-center gap-2 text-fg-muted">
              <Lock className="size-4" aria-hidden />{' '}
              {holiday ? 'Calculado automaticamente pelo planner; não pode ser editado.' : 'Somente leitura: as agendas conectadas não são alteradas pelo planner.'}
            </p>
          )}
          {(pending || external?.row.sync_status === 'pending') && (
            <p className="flex items-center gap-2 text-fg-muted">
              <CloudUpload className="size-4" aria-hidden /> Alterações aguardando sincronização
            </p>
          )}
          {(e.recurrence_rule || e.recurrence_parent_id) && (
            <p className="flex items-center gap-2">
              <Repeat className="size-4 text-fg-muted" aria-hidden />
              {e.recurrence_rule
                ? describeRecurrence(rruleToSpec(e.recurrence_rule))
                : external
                  ? 'Ocorrência de uma série do Outlook'
                  : 'Ocorrência alterada de uma série'}
            </p>
          )}
          {category && (
            <p className="flex items-center gap-2">
              <Tag className="size-4 text-fg-muted" aria-hidden /> {category.name}
            </p>
          )}
          {e.location && (
            <p className="flex items-start gap-2 break-words">
              <MapPin className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden /> {e.location}
            </p>
          )}
          {e.reminder_minutes.length > 0 && (
            <p className="flex items-center gap-2">
              <Bell className="size-4 text-fg-muted" aria-hidden /> {e.reminder_minutes.map(reminderLabel).join(', ')}
            </p>
          )}
          {!e.all_day && e.timezone !== Intl.DateTimeFormat().resolvedOptions().timeZone && (
            <p className="text-xs text-fg-muted">Criado no fuso {e.timezone.replaceAll('_', ' ')}; exibido no horário deste dispositivo.</p>
          )}
          {external?.row.online_meeting_url && (
            <a
              href={external.row.online_meeting_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 font-medium text-primary hover:underline"
            >
              <Video className="size-4" aria-hidden /> Entrar na reunião online
            </a>
          )}
          {external && external.row.attendees.length > 0 && (
            <p className="flex items-start gap-2">
              <Users className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
              <span className="break-words">
                {external.row.attendees.slice(0, 8).map((a) => a.name || a.email).join(', ')}
                {external.row.attendees.length > 8 && ` e mais ${external.row.attendees.length - 8}`}
              </span>
            </p>
          )}
          {e.description && <p className="whitespace-pre-wrap rounded-md bg-surface-secondary p-3">{e.description}</p>}
          {external?.row.web_link && (
            <a
              href={external.row.web_link}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 text-sm font-medium text-primary hover:underline"
            >
              <ExternalLink className="size-4" aria-hidden /> Abrir no Outlook
            </a>
          )}
        </div>
        {editable && (
          <DialogFooter>
            <Button variant="outline" onClick={onDelete}>
              <Trash2 /> Excluir
            </Button>
            <Button onClick={onEdit}>
              <Pencil /> Editar
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  )
}
