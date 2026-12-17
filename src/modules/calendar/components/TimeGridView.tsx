import { format, isSameDay, isToday } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { CloudUpload, Repeat } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { CategoryRow } from '@/infrastructure/supabase/database.types'
import { blend, readableTextOn } from '@/lib/color'
import { resolveTheme, useThemeStore } from '@/stores/themeStore'
import { cn } from '@/lib/utils'
import { eventColor } from '../lib/colors'
import { layoutDay } from '../lib/layout'
import { occurrencesOnDay, type Occurrence } from '../lib/occurrences'
import { formatTime, formatTimeRange } from '../lib/time'
import { EventChip } from './EventChip'

export const HOUR_PX = 52
const SNAP_MIN = 15
const LONG_PRESS_MS = 350

interface Props {
  days: Date[]
  occurrences: Occurrence[]
  categories: Map<string, CategoryRow>
  pendingIds: Set<string>
  canEdit: boolean
  onSelect: (o: Occurrence) => void
  onCreateAt: (start: Date, allDay: boolean) => void
  onMove: (o: Occurrence, newStart: Date) => void
}

interface DragState {
  occurrence: Occurrence
  pointerId: number
  x: number
  y: number
  dayIndex: number
  active: boolean
  deltaMin: number
  deltaDay: number
  colWidth: number
  timer?: number
}

export function TimeGridView({ days, occurrences, categories, pendingIds, canEdit, onSelect, onCreateAt, onMove }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const columnsRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [now, setNow] = useState(() => new Date())
  const isDark = resolveTheme(useThemeStore((s) => s.preference)) === 'dark'

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  // Rola para 7h (ou para agora) ao abrir.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    // Primeiro compromisso com horário do período (ou 7h); com hoje visível, também considera a hora atual.
    const timed = occurrences.filter((o) => !o.allDay)
    const earliest = timed.length ? Math.min(...timed.map((o) => o.start.getHours())) : 7
    const target = days.some((d) => isToday(d)) ? Math.min(earliest, Math.max(0, new Date().getHours() - 1)) : earliest
    el.scrollTop = Math.max(0, target - 1) * HOUR_PX
    // Reposiciona só ao trocar de período, não a cada alteração de evento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days])

  // Safari/iPad: impede a rolagem enquanto um evento está sendo arrastado.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const block = (e: TouchEvent) => {
      if (dragRef.current?.active) e.preventDefault()
    }
    el.addEventListener('touchmove', block, { passive: false })
    return () => el.removeEventListener('touchmove', block)
  }, [])

  const perDay = useMemo(
    () => days.map((d) => ({ day: d, all: occurrencesOnDay(occurrences, d) })),
    [days, occurrences],
  )
  const hasAllDay = perDay.some((d) => d.all.some((o) => o.allDay))

  function updateDrag(next: DragState | null) {
    dragRef.current = next
    setDrag(next ? { ...next } : null)
  }

  function onBlockPointerDown(e: ReactPointerEvent, o: Occurrence, dayIndex: number) {
    if (e.button !== 0) return
    e.stopPropagation()
    const draggable = canEdit && !o.event.recurrence_rule && !o.event.recurrence_parent_id
    const colWidth = (columnsRef.current?.clientWidth ?? 0) / days.length
    const state: DragState = { occurrence: o, pointerId: e.pointerId, x: e.clientX, y: e.clientY, dayIndex, active: false, deltaMin: 0, deltaDay: 0, colWidth }
    if (draggable && e.pointerType === 'touch') {
      state.timer = window.setTimeout(() => {
        if (dragRef.current === state) updateDrag({ ...state, active: true })
      }, LONG_PRESS_MS)
    }
    dragRef.current = state
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
    if (!draggable) dragRef.current = { ...state, deltaMin: Number.NaN } // marca como não arrastável
  }

  function onBlockPointerMove(e: ReactPointerEvent) {
    const s = dragRef.current
    if (!s || s.pointerId !== e.pointerId || Number.isNaN(s.deltaMin)) return
    const dx = e.clientX - s.x
    const dy = e.clientY - s.y
    if (!s.active) {
      if (e.pointerType === 'touch') {
        // Movimento antes do toque longo = rolagem: cancela o arraste.
        if (Math.hypot(dx, dy) > 8) {
          window.clearTimeout(s.timer)
          dragRef.current = null
        }
        return
      }
      if (Math.hypot(dx, dy) < 5) return
      s.active = true
    }
    const colWidth = s.colWidth || 1
    const deltaMin = Math.round((dy / HOUR_PX) * 60 / SNAP_MIN) * SNAP_MIN
    const deltaDay = Math.max(-s.dayIndex, Math.min(days.length - 1 - s.dayIndex, Math.round(dx / colWidth)))
    updateDrag({ ...s, deltaMin, deltaDay })
  }

  function onBlockPointerUp(e: ReactPointerEvent) {
    const s = dragRef.current
    if (!s || s.pointerId !== e.pointerId) return
    window.clearTimeout(s.timer)
    updateDrag(null)
    if (s.active && (s.deltaMin || s.deltaDay)) {
      const start = new Date(s.occurrence.start)
      start.setDate(start.getDate() + s.deltaDay)
      start.setMinutes(start.getMinutes() + s.deltaMin)
      onMove(s.occurrence, start)
    } else if (!s.active) {
      onSelect(s.occurrence)
    }
  }

  function onColumnClick(e: React.MouseEvent<HTMLDivElement>, day: Date) {
    if (!canEdit) return
    const rect = e.currentTarget.getBoundingClientRect()
    const minutes = Math.floor(((e.clientY - rect.top) / HOUR_PX) * 2) * 30
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, Math.max(0, Math.min(minutes, 23 * 60 + 30)))
    onCreateAt(start, false)
  }

  const gridCols = { gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-surface">
      {/* Cabeçalho dos dias */}
      <div className="flex border-b border-border">
        <div className="w-11 shrink-0 sm:w-14" />
        <div className="grid flex-1" style={gridCols}>
          {days.map((d) => (
            <div key={d.toISOString()} className="flex flex-col items-center gap-0.5 py-2">
              <span className="text-[11px] font-medium uppercase tracking-wide text-fg-muted">
                {days.length === 1 ? format(d, 'EEEE', { locale: ptBR }) : format(d, 'EEEE', { locale: ptBR }).slice(0, 3)}
              </span>
              <span
                className={cn(
                  'grid size-7 place-items-center rounded-full text-sm font-semibold sm:size-8 sm:text-base',
                  isToday(d) && 'bg-primary text-primary-foreground',
                )}
              >
                {format(d, 'd')}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Dia inteiro */}
      {hasAllDay && (
        <div className="flex border-b border-border">
          <div className="flex w-11 shrink-0 items-center justify-end pr-1.5 text-[10px] text-fg-muted sm:w-14 sm:pr-2"><span className="hidden sm:inline">dia todo</span><span className="sm:hidden" aria-label="dia todo">•</span></div>
          <div className="grid flex-1 gap-px" style={gridCols}>
            {perDay.map(({ day, all }) => (
              <div key={day.toISOString()} className="flex flex-col gap-0.5 p-0.5">
                {all
                  .filter((o) => o.allDay)
                  .map((o) => (
                    <EventChip key={o.key} occurrence={o} categories={categories} pending={pendingIds.has(o.event.id)} onSelect={onSelect} compact />
                  ))}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grade de horários */}
      {/* Focável para rolar pelo teclado (WCAG 2.1.1 / axe scrollable-region-focusable). */}
      <div ref={scrollRef} tabIndex={0} role="region" aria-label="Horários" className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-2 focus-visible:outline-ring">
        <div className="flex" style={{ height: HOUR_PX * 24 }}>
          <div className="relative w-11 shrink-0 sm:w-14">
            {Array.from({ length: 23 }, (_, i) => i + 1).map((h) => (
              <span key={h} className="absolute right-1.5 -translate-y-1/2 text-[10px] tabular-nums text-fg-muted sm:right-2 sm:text-[11px]" style={{ top: h * HOUR_PX }}>
                {String(h).padStart(2, '0')}:00
              </span>
            ))}
          </div>
          <div ref={columnsRef} className="relative grid flex-1" style={gridCols}>
            {perDay.map(({ day, all }, dayIndex) => {
              const positioned = layoutDay(all, day)
              return (
                <div
                  key={day.toISOString()}
                  className={cn('relative border-l border-border', canEdit && 'cursor-cell')}
                  onClick={(e) => onColumnClick(e, day)}
                  style={{
                    backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, var(--border) ${HOUR_PX - 1}px, var(--border) ${HOUR_PX}px)`,
                  }}
                >
                  {isSameDay(day, now) && (
                    <div
                      className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-danger-strong"
                      style={{ top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR_PX }}
                      aria-hidden
                    >
                      <span className="absolute -left-1 -top-[3px] size-2 rounded-full bg-danger-strong" />
                    </div>
                  )}
                  {positioned.map((p) => {
                    const o = p.occurrence
                    const color = eventColor(o.event, categories)
                    // Fundo opaco calculado + texto com contraste garantido (WCAG AA) nos dois temas.
                    const background = isDark ? blend(color, '#2B342D', 0.28) : blend(color, '#FFFFFF', 0.6)
                    const textColor = readableTextOn(background)
                    const isDragging = drag?.occurrence.key === o.key && drag.active
                    const colWidth = 100 / p.columns
                    const heightPx = ((p.endMin - p.startMin) / 60) * HOUR_PX
                    return (
                      <div
                        key={o.key}
                        role="button"
                        tabIndex={0}
                        onPointerDown={(e) => onBlockPointerDown(e, o, dayIndex)}
                        onPointerMove={onBlockPointerMove}
                        onPointerUp={onBlockPointerUp}
                        onPointerCancel={() => {
                          window.clearTimeout(dragRef.current?.timer)
                          updateDrag(null)
                        }}
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            onSelect(o)
                          }
                        }}
                        className={cn(
                          'absolute z-10 select-none overflow-hidden rounded-[6px] border-l-[3px] px-1.5 py-1 text-xs shadow-soft outline-offset-1',
                          isDragging ? 'z-30 opacity-90 shadow-pop' : 'transition-[filter] hover:brightness-95',
                        )}
                        style={{
                          top: (p.startMin / 60) * HOUR_PX,
                          height: Math.max(heightPx - 2, 18),
                          left: `calc(${p.column * colWidth}% + 2px)`,
                          width: `calc(${colWidth}% - 4px)`,
                          borderLeftColor: color,
                          backgroundColor: background,
                          color: textColor,
                          WebkitTouchCallout: 'none',
                          transform: isDragging
                            ? `translate(${drag.deltaDay * drag.colWidth}px, ${(drag.deltaMin / 60) * HOUR_PX}px)`
                            : undefined,
                        }}
                      >
                        <div className="flex items-center gap-1">
                          <span className="min-w-0 flex-1 truncate font-semibold">{o.event.title}</span>
                          {o.recurring && <Repeat className="size-3 shrink-0" aria-hidden />}
                          {pendingIds.has(o.event.id) && <CloudUpload className="size-3 shrink-0" aria-label="Aguardando sincronização" />}
                        </div>
                        {heightPx > 34 && (
                          <div className="truncate tabular-nums opacity-90">
                            {isDragging
                              ? formatTime(new Date(o.start.getTime() + (drag.deltaDay * 1440 + drag.deltaMin) * 60_000))
                              : formatTimeRange(o.start, o.end)}
                          </div>
                        )}
                        {heightPx > 56 && o.event.location && <div className="truncate opacity-90">{o.event.location}</div>}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
