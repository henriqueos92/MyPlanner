import type { Occurrence } from './occurrences'

export interface PositionedOccurrence {
  occurrence: Occurrence
  /** Minutos desde 00:00 do dia (recortados ao dia). */
  startMin: number
  endMin: number
  column: number
  columns: number
}

const MIN_DURATION = 20

/**
 * Distribui eventos com horário de um dia em colunas, de forma que eventos
 * sobrepostos fiquem lado a lado (algoritmo guloso por grupos de sobreposição).
 */
export function layoutDay(occurrences: Occurrence[], day: Date): PositionedOccurrence[] {
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime()
  const items = occurrences
    .filter((o) => !o.allDay)
    .map((o) => {
      const s = Math.max(o.start.getTime(), dayStart)
      const e = Math.min(Math.max(o.end.getTime(), o.start.getTime()), dayEnd)
      const startMin = Math.round((s - dayStart) / 60_000)
      const endMin = Math.max(startMin + MIN_DURATION, Math.round((e - dayStart) / 60_000))
      return { occurrence: o, startMin, endMin: Math.min(endMin, 24 * 60), column: 0, columns: 1 }
    })
    .sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin)

  const result: PositionedOccurrence[] = []
  let group: PositionedOccurrence[] = []
  let columnsEnd: number[] = []
  let groupEnd = -1

  const flush = () => {
    const n = columnsEnd.length
    for (const it of group) it.columns = n
    result.push(...group)
    group = []
    columnsEnd = []
  }

  for (const item of items) {
    if (item.startMin >= groupEnd && group.length) flush()
    let col = columnsEnd.findIndex((end) => end <= item.startMin)
    if (col === -1) {
      col = columnsEnd.length
      columnsEnd.push(item.endMin)
    } else {
      columnsEnd[col] = item.endMin
    }
    item.column = col
    group.push(item)
    groupEnd = Math.max(groupEnd, item.endMin)
  }
  if (group.length) flush()
  return result
}
