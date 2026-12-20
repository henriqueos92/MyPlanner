-- =============================================================================
-- My Planner — Migration 006: Projetos, metas e hábitos (Fase 7)
-- * Projetos e metas pertencem ao workspace (regras do conteúdo).
-- * Hábitos e registros de hábito são pessoais (como lembretes).
-- * Tarefas podem pertencer a um projeto do mesmo workspace.
-- =============================================================================

create type public.project_status as enum ('planned', 'active', 'paused', 'completed', 'cancelled');
create type public.habit_frequency as enum ('daily', 'weekly');

create table public.planner_projects (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 120),
  description  text not null default '' check (char_length(description) <= 5000),
  status       public.project_status not null default 'active',
  color        text not null default '#A3B5A5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  start_date   date,
  due_date     date,
  owner_id     uuid references auth.users (id) on delete set null,
  sort_order   double precision not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz,
  constraint planner_projects_dates check (start_date is null or due_date is null or start_date <= due_date)
);
create index planner_projects_ws_updated_idx on public.planner_projects (workspace_id, updated_at);

create table public.planner_goals (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  title         text not null check (char_length(btrim(title)) between 1 and 200),
  description   text not null default '' check (char_length(description) <= 5000),
  project_id    uuid references public.planner_projects (id) on delete set null,
  target_date   date,
  -- Indicador: progresso = current_value / target_value (ex.: 3 de 12 livros; 40 de 100 %).
  unit          text not null default '%' check (char_length(unit) <= 30),
  start_value   numeric not null default 0,
  current_value numeric not null default 0,
  target_value  numeric not null default 100 check (target_value <> start_value),
  completed_at  timestamptz,
  sort_order    double precision not null default 0,
  created_by    uuid references auth.users (id) on delete set null,
  updated_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       int not null default 1,
  deleted_at    timestamptz
);
create index planner_goals_ws_updated_idx on public.planner_goals (workspace_id, updated_at);

create table public.planner_habits (
  id               uuid primary key default gen_random_uuid(),
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  color            text not null default '#B9C5A6' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  frequency        public.habit_frequency not null default 'daily',
  -- daily: dias da semana em que vale (0 = domingo … 6 = sábado); weekly: vezes por semana.
  weekdays         int[] not null default '{0,1,2,3,4,5,6}' check (weekdays <@ array[0,1,2,3,4,5,6] and cardinality(weekdays) between 1 and 7),
  times_per_week   int not null default 3 check (times_per_week between 1 and 7),
  goal_id          uuid references public.planner_goals (id) on delete set null,
  archived_at      timestamptz,
  sort_order       double precision not null default 0,
  created_by       uuid references auth.users (id) on delete cascade,
  updated_by       uuid references auth.users (id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  version          int not null default 1,
  deleted_at       timestamptz
);
create index planner_habits_owner_updated_idx on public.planner_habits (created_by, updated_at);

create table public.habit_logs (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  habit_id     uuid not null references public.planner_habits (id) on delete cascade,
  log_date     date not null,
  created_by   uuid references auth.users (id) on delete cascade,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz
);
-- Um registro ativo por hábito e dia (desmarcar = tombstone; marcar de novo = restore).
create unique index habit_logs_one_per_day on public.habit_logs (habit_id, log_date) where deleted_at is null;
create index habit_logs_owner_updated_idx on public.habit_logs (created_by, updated_at);

-- Tarefas ↔ projetos
alter table public.planner_tasks add column project_id uuid references public.planner_projects (id) on delete set null;
create index planner_tasks_project_idx on public.planner_tasks (project_id);
grant update (project_id) on public.planner_tasks to authenticated;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['planner_projects', 'planner_goals', 'planner_habits', 'habit_logs'] loop
    execute format('create trigger %1$s_audit before insert or update on public.%1$I
      for each row execute function private.set_audit_fields()', t);
    execute format('create trigger %1$s_ws_immutable before update on public.%1$I
      for each row execute function private.prevent_workspace_change()', t);
  end loop;
end;
$$;

-- Referências no mesmo workspace (projeto da tarefa/meta, meta do hábito, hábito do registro, responsável).
create or replace function private.validate_planning_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb := to_jsonb(new);
  r uuid;
begin
  r := (v ->> 'project_id')::uuid;
  if r is not null and not exists (select 1 from public.planner_projects where id = r and workspace_id = new.workspace_id) then
    raise exception 'Projeto de outro workspace' using errcode = '23503';
  end if;
  r := (v ->> 'goal_id')::uuid;
  if r is not null and not exists (select 1 from public.planner_goals where id = r and workspace_id = new.workspace_id) then
    raise exception 'Meta de outro workspace' using errcode = '23503';
  end if;
  r := (v ->> 'habit_id')::uuid;
  if r is not null and not exists (
    select 1 from public.planner_habits where id = r and workspace_id = new.workspace_id and created_by = auth.uid()
  ) and auth.uid() is not null then
    raise exception 'Hábito inexistente ou de outra pessoa' using errcode = '23503';
  end if;
  r := (v ->> 'owner_id')::uuid;
  if r is not null and not exists (select 1 from public.workspace_members where user_id = r and workspace_id = new.workspace_id) then
    raise exception 'O responsável precisa ser membro do workspace' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger planner_projects_refs before insert or update on public.planner_projects
  for each row execute function private.validate_planning_refs();
create trigger planner_goals_refs before insert or update on public.planner_goals
  for each row execute function private.validate_planning_refs();
create trigger planner_habits_refs before insert or update on public.planner_habits
  for each row execute function private.validate_planning_refs();
create trigger habit_logs_refs before insert or update on public.habit_logs
  for each row execute function private.validate_planning_refs();
create trigger planner_tasks_project_ref before insert or update of project_id on public.planner_tasks
  for each row execute function private.validate_planning_refs();

-- Meta concluída quando atinge o alvo (em qualquer direção: crescer ou reduzir).
create or replace function private.sync_goal_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.target_value > new.start_value and new.current_value >= new.target_value)
     or (new.target_value < new.start_value and new.current_value <= new.target_value) then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger planner_goals_completion before insert or update on public.planner_goals
  for each row execute function private.sync_goal_completion();

-- -----------------------------------------------------------------------------
-- RLS
-- -----------------------------------------------------------------------------
alter table public.planner_projects enable row level security;
alter table public.planner_goals enable row level security;
alter table public.planner_habits enable row level security;
alter table public.habit_logs enable row level security;

revoke all on public.planner_projects, public.planner_goals, public.planner_habits, public.habit_logs from anon, authenticated;
grant select, insert on public.planner_projects, public.planner_goals, public.planner_habits, public.habit_logs to authenticated;
grant update (name, description, status, color, start_date, due_date, owner_id, sort_order, deleted_at) on public.planner_projects to authenticated;
grant update (title, description, project_id, target_date, unit, start_value, current_value, target_value, sort_order, deleted_at)
  on public.planner_goals to authenticated;
grant update (name, color, frequency, weekdays, times_per_week, goal_id, archived_at, sort_order, deleted_at)
  on public.planner_habits to authenticated;
grant update (deleted_at) on public.habit_logs to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['planner_projects', 'planner_goals'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated
       using (private.is_workspace_member(workspace_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated
       with check (private.has_workspace_role(workspace_id, ''editor''))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated
       using (private.has_workspace_role(workspace_id, ''editor''))
       with check (private.has_workspace_role(workspace_id, ''editor''))', t);
  end loop;
  -- Hábitos e registros: pessoais.
  foreach t in array array['planner_habits', 'habit_logs'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated
       using (created_by = (select auth.uid()) and private.is_workspace_member(workspace_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated
       with check (private.is_workspace_member(workspace_id))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated
       using (created_by = (select auth.uid()) and private.is_workspace_member(workspace_id))
       with check (created_by = (select auth.uid()) and private.is_workspace_member(workspace_id))', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Sincronização: novas entidades
-- -----------------------------------------------------------------------------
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
    when 'notebook' then array['title', 'description', 'color', 'category_id', 'sort_order']
    when 'page' then array['notebook_id', 'title', 'body', 'background', 'width', 'height', 'sort_order']
    when 'stroke' then array['page_id', 'tool', 'color', 'width', 'points', 'sort_order']
    when 'item' then array['page_id', 'kind', 'storage_path', 'mime_type', 'x', 'y', 'w', 'h', 'sort_order']
    when 'project' then array['name', 'description', 'status', 'color', 'start_date', 'due_date', 'owner_id', 'sort_order']
    when 'goal' then array['title', 'description', 'project_id', 'target_date', 'unit', 'start_value', 'current_value',
      'target_value', 'sort_order']
    when 'habit' then array['name', 'color', 'frequency', 'weekdays', 'times_per_week', 'goal_id', 'archived_at', 'sort_order']
    when 'habit_log' then array['habit_id', 'log_date']
  end;
$$;

create or replace function private.sync_table(p_entity_type text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_entity_type
    when 'category' then 'planner_categories'
    when 'event' then 'planner_events'
    when 'task' then 'planner_tasks'
    when 'reminder' then 'reminders'
    when 'notebook' then 'notebooks'
    when 'page' then 'notebook_pages'
    when 'stroke' then 'notebook_strokes'
    when 'item' then 'notebook_items'
    when 'project' then 'planner_projects'
    when 'goal' then 'planner_goals'
    when 'habit' then 'planner_habits'
    when 'habit_log' then 'habit_logs'
  end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.planner_projects, public.planner_goals,
      public.planner_habits, public.habit_logs;
  end if;
end;
$$;
