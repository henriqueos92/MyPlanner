-- Texto digitado na folha do caderno: fonte escolhida por página.
-- O texto continua em notebook_pages.body; text_font só define como ele é desenhado
-- (alinhado às pautas). Valores conhecidos pelo app: sans, serif, script, hand.
alter table public.notebook_pages
  add column text_font text not null default 'hand'
  check (text_font in ('sans', 'serif', 'script', 'hand'));

grant update (text_font) on public.notebook_pages to authenticated;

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
    when 'page' then array['notebook_id', 'title', 'body', 'background', 'width', 'height', 'sort_order', 'page_date', 'text_font']
    when 'stroke' then array['page_id', 'tool', 'color', 'width', 'points', 'sort_order']
    when 'item' then array['page_id', 'kind', 'storage_path', 'mime_type', 'x', 'y', 'w', 'h', 'sort_order']
    when 'project' then array['name', 'description', 'status', 'color', 'start_date', 'due_date', 'owner_id', 'sort_order']
    when 'goal' then array['title', 'description', 'project_id', 'target_date', 'unit', 'start_value', 'current_value',
      'target_value', 'sort_order']
    when 'habit' then array['name', 'color', 'frequency', 'weekdays', 'times_per_week', 'goal_id', 'archived_at', 'sort_order']
    when 'habit_log' then array['habit_id', 'log_date']
  end;
$$;
