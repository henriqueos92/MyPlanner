-- Imagens do caderno: girar e recortar.
-- x/y/w/h continuam sendo a caixa exibida na página (já girada e recortada).
-- rotation: giro em graus (múltiplos de 90). crop_*: recorte na imagem original,
-- em frações de 0 a 1 (o padrão 0,0,1,1 é a imagem inteira). O arquivo original não muda.
alter table public.notebook_items
  add column rotation smallint not null default 0 check (rotation in (0, 90, 180, 270)),
  add column crop_x real not null default 0 check (crop_x >= 0 and crop_x < 1),
  add column crop_y real not null default 0 check (crop_y >= 0 and crop_y < 1),
  add column crop_w real not null default 1 check (crop_w > 0 and crop_w <= 1),
  add column crop_h real not null default 1 check (crop_h > 0 and crop_h <= 1),
  add constraint notebook_items_crop_inside check (crop_x + crop_w <= 1.0001 and crop_y + crop_h <= 1.0001);

grant update (rotation, crop_x, crop_y, crop_w, crop_h) on public.notebook_items to authenticated;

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
    when 'item' then array['page_id', 'kind', 'storage_path', 'mime_type', 'x', 'y', 'w', 'h', 'sort_order',
      'rotation', 'crop_x', 'crop_y', 'crop_w', 'crop_h']
    when 'project' then array['name', 'description', 'status', 'color', 'start_date', 'due_date', 'owner_id', 'sort_order']
    when 'goal' then array['title', 'description', 'project_id', 'target_date', 'unit', 'start_value', 'current_value',
      'target_value', 'sort_order']
    when 'habit' then array['name', 'color', 'frequency', 'weekdays', 'times_per_week', 'goal_id', 'archived_at', 'sort_order']
    when 'habit_log' then array['habit_id', 'log_date']
  end;
$$;
