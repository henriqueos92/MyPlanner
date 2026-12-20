import type {
  CategoryRow,
  EventRow,
  GoalRow,
  HabitLogRow,
  HabitRow,
  NotebookItemRow,
  NotebookPageRow,
  NotebookRow,
  NotebookStrokeRow,
  ProjectRow,
  ReminderRow,
  TaskRow,
} from '@/infrastructure/supabase/database.types'

export type EntityType = 'category' | 'event' | 'task' | 'reminder' | 'notebook' | 'page' | 'stroke' | 'item' | 'project' | 'goal' | 'habit' | 'habit_log'

export interface EntityMap {
  category: CategoryRow
  event: EventRow
  task: TaskRow
  reminder: ReminderRow
  notebook: NotebookRow
  page: NotebookPageRow
  stroke: NotebookStrokeRow
  item: NotebookItemRow
  project: ProjectRow
  goal: GoalRow
  habit: HabitRow
  habit_log: HabitLogRow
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
  project: { local: 'projects', remote: 'planner_projects' },
  goal: { local: 'goals', remote: 'planner_goals' },
  habit: { local: 'habits', remote: 'planner_habits' },
  habit_log: { local: 'habitLogs', remote: 'habit_logs' },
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
  project: 'Projeto',
  goal: 'Meta',
  habit: 'Hábito',
  habit_log: 'Registro de hábito',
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
        project_id: null,
        completed_at: null,
        sort_order: 0,
  },
  reminder: { notes: '', recurrence_rule: null, event_id: null, task_id: null, completed_at: null },
  notebook: { description: '', color: '#E8C4A8', category_id: null, sort_order: 0, kind: 'notebook' },
  page: { title: '', body: '', background: 'lined', width: 1000, height: 1414, sort_order: 0, page_date: null, text_font: 'hand' },
  stroke: { sort_order: 0 },
  item: { kind: 'image', mime_type: 'image/jpeg', x: 0, y: 0, w: 300, h: 200, rotation: 0, crop_x: 0, crop_y: 0, crop_w: 1, crop_h: 1, sort_order: 0 },
  project: { description: '', status: 'active', color: '#A3B5A5', start_date: null, due_date: null, owner_id: null, sort_order: 0 },
  goal: { description: '', project_id: null, target_date: null, unit: '%', start_value: 0, current_value: 0, target_value: 100, completed_at: null, sort_order: 0 },
  habit: { color: '#B9C5A6', frequency: 'daily', weekdays: [0, 1, 2, 3, 4, 5, 6], times_per_week: 3, goal_id: null, archived_at: null, sort_order: 0 },
  habit_log: {},
}
