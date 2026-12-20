-- =============================================================================
-- My Planner — Nova identidade (papel creme e terracota).
-- planner_settings.accent passa a guardar o TEMA (capa + paleta): terracotta,
-- aurora, bordo, rose ou noite. Valores antigos (sage, mist, lavender, sand...)
-- vão para a terracota.
-- =============================================================================
alter table public.planner_settings alter column accent set default 'terracotta';
update public.planner_settings set accent = 'terracotta'
  where accent not in ('terracotta', 'aurora', 'bordo', 'rose', 'noite');

-- =============================================================================
-- Página do dia: cada workspace tem um caderno "Diário" (kind = 'journal') com
-- uma página por data (page_date). Escrita à mão, texto e imagens usam o mesmo
-- editor dos cadernos.
-- =============================================================================
alter table public.notebooks
  add column kind text not null default 'notebook' check (kind in ('notebook', 'journal'));
alter table public.notebook_pages add column page_date date;

-- Um diário por workspace e uma página por dia (registros excluídos não contam).
create unique index notebooks_one_journal_per_ws on public.notebooks (workspace_id)
  where kind = 'journal' and deleted_at is null;
create unique index notebook_pages_one_per_day on public.notebook_pages (notebook_id, page_date)
  where page_date is not null and deleted_at is null;

-- O tipo do caderno é definido na criação e não muda; a data da página pode ser corrigida.
grant update (page_date) on public.notebook_pages to authenticated;

create or replace function private.sync_columns(p_entity_type text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_entity_type
    when 'category' then array['name', 'color', 'kind', 'sort_order']
    when 'event' then array['title', 'description', 'location', 'starts_at', 'ends_at', 'all_day', 'timezone',
      'recurrence_rule', 'recurrence_exdates', 'recurrence_parent_id', 'original_start', 'category_id', 'color',
      'reminder_minutes', 'attendees']
    when 'task' then array['title', 'description', 'status', 'priority', 'start_date', 'due_date', 'due_time',
      'category_id', 'assignee_id', 'event_id', 'sort_order', 'project_id']
    when 'reminder' then array['title', 'notes', 'remind_at', 'recurrence_rule', 'event_id', 'task_id',
      'completed_at']
    when 'notebook' then array['title', 'description', 'color', 'category_id', 'sort_order', 'kind']
    when 'page' then array['notebook_id', 'title', 'body', 'background', 'width', 'height', 'sort_order', 'page_date']
    when 'stroke' then array['page_id', 'tool', 'color', 'width', 'points', 'sort_order']
    when 'item' then array['page_id', 'kind', 'storage_path', 'mime_type', 'x', 'y', 'w', 'h', 'sort_order']
    when 'project' then array['name', 'description', 'status', 'color', 'start_date', 'due_date', 'owner_id', 'sort_order']
    when 'goal' then array['title', 'description', 'project_id', 'target_date', 'unit', 'start_value', 'current_value',
      'target_value', 'sort_order']
    when 'habit' then array['name', 'color', 'frequency', 'weekdays', 'times_per_week', 'goal_id', 'archived_at', 'sort_order']
    when 'habit_log' then array['habit_id', 'log_date']
  end;
$$;
