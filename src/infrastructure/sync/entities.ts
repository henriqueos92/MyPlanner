import type {
  CategoryRow,
  EventRow,
  NotebookItemRow,
  NotebookPageRow,
  NotebookRow,
  NotebookStrokeRow,
  ReminderRow,
  TaskRow,
} from '@/infrastructure/supabase/database.types'

export type EntityType = 'category' | 'event' | 'task' | 'reminder' | 'notebook' | 'page' | 'stroke' | 'item'

export interface EntityMap {
  category: CategoryRow
  event: EventRow
  task: TaskRow
  reminder: ReminderRow
  notebook: NotebookRow
  page: NotebookPageRow
  stroke: NotebookStrokeRow
  item: NotebookItemRow
}

export const ENTITIES = {
  category: { local: 'categories', remote: 'planner_categories' },
  event: { local: 'events', remote: 'planner_events' },
  task: { local: 'tasks', remote: 'planner_tasks' },
  reminder: { local: 'reminders', remote: 'reminders' },
  notebook: { local: 'notebooks', remote: 'notebooks' },
  page: { local: 'pages', remote: 'notebook_pages' },
  stroke: { local: 'strokes', remote: 'notebook_strokes' },
  item: { local: 'items', remote: 'notebook_items' },
} as const satisfies Record<EntityType, { local: string; remote: string }>

export const ENTITY_TYPES = Object.keys(ENTITIES) as EntityType[]

export const ENTITY_LABEL: Record<EntityType, string> = {
  category: 'Categoria',
  event: 'Evento',
  task: 'Tarefa',
  reminder: 'Lembrete',
  notebook: 'Caderno',
  page: 'Página',
  stroke: 'Traço',
  item: 'Imagem',
}

/** Completa um registro vindo do servidor com os defaults (protege contra colunas ausentes). */
export function normalizeRecord<T extends EntityType>(type: T, record: Record<string, unknown>): EntityMap[T] {
  const defaults = entityDefaults(type) as Record<string, unknown>
  const out: Record<string, unknown> = { ...defaults }
  for (const [k, v] of Object.entries(record)) if (v !== undefined && !(v === null && Array.isArray(defaults[k]))) out[k] = v
  return out as unknown as EntityMap[T]
}

/** Valores padrão de cada entidade (espelham os defaults do banco). */
export function entityDefaults<T extends EntityType>(type: T): Partial<EntityMap[T]> {
  return DEFAULTS[type] as Partial<EntityMap[T]>
}

const DEFAULTS: { [K in EntityType]: Partial<EntityMap[K]> } = {
  category: { color: '#A3B5A5', kind: 'any', sort_order: 0 },
  event: {
        description: '',
        location: '',
        all_day: false,
        timezone: 'America/Sao_Paulo',
        recurrence_rule: null,
        recurrence_exdates: [],
        recurrence_parent_id: null,
        original_start: null,
        category_id: null,
        color: null,
        reminder_minutes: [],
        attendees: [],
  },
  task: {
        description: '',
        status: 'todo',
        priority: 'medium',
        start_date: null,
        due_date: null,
        due_time: null,
        category_id: null,
        assignee_id: null,
        event_id: null,
        completed_at: null,
        sort_order: 0,
  },
  reminder: { notes: '', recurrence_rule: null, event_id: null, task_id: null, completed_at: null },
  notebook: { description: '', color: '#A3B5A5', category_id: null, sort_order: 0 },
  page: { title: '', body: '', background: 'lined', width: 1000, height: 1414, sort_order: 0 },
  stroke: { sort_order: 0 },
  item: { kind: 'image', mime_type: 'image/jpeg', x: 0, y: 0, w: 300, h: 200, sort_order: 0 },
}
