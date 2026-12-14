-- =============================================================================
-- My Planner — Migration 002: Organização
-- Categorias, eventos, tarefas, lembretes e sincronização idempotente (outbox).
--
-- Exclusões são lógicas (deleted_at = tombstone): os registros excluídos continuam
-- visíveis para a reconciliação dos dispositivos e não "ressuscitam".
-- =============================================================================

create type public.task_status as enum ('todo', 'in_progress', 'done', 'cancelled');
create type public.task_priority as enum ('low', 'medium', 'high', 'urgent');
create type public.category_kind as enum ('any', 'event', 'task');

-- -----------------------------------------------------------------------------
-- planner_categories
-- -----------------------------------------------------------------------------
create table public.planner_categories (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  color        text not null default '#A3B5A5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  kind         public.category_kind not null default 'any',
  sort_order   int not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz
);
create index planner_categories_ws_updated_idx on public.planner_categories (workspace_id, updated_at);

-- -----------------------------------------------------------------------------
-- planner_events
-- Eventos de dia inteiro guardam starts_at/ends_at à meia-noite UTC (data "flutuante");
-- ends_at é exclusivo. Eventos com horário guardam instantes reais + timezone de origem.
-- -----------------------------------------------------------------------------
create table public.planner_events (
  id                  uuid primary key default gen_random_uuid(),
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  title               text not null check (char_length(btrim(title)) between 1 and 200),
  description         text not null default '' check (char_length(description) <= 10000),
  location            text not null default '' check (char_length(location) <= 500),
  starts_at           timestamptz not null,
  ends_at             timestamptz not null,
  all_day             boolean not null default false,
  timezone            text not null default 'America/Sao_Paulo' check (char_length(timezone) <= 64),
  recurrence_rule     text check (recurrence_rule is null or char_length(recurrence_rule) <= 500),
  recurrence_exdates  timestamptz[] not null default '{}',
  -- Ocorrência editada isoladamente ("somente este evento").
  recurrence_parent_id uuid references public.planner_events (id) on delete cascade,
  original_start      timestamptz,
  category_id         uuid references public.planner_categories (id) on delete set null,
  color               text check (color is null or color ~ '^#[0-9A-Fa-f]{6}$'),
  reminder_minutes    int[] not null default '{}' check (cardinality(reminder_minutes) <= 5),
  attendees           jsonb not null default '[]'::jsonb check (jsonb_typeof(attendees) = 'array'),
  created_by          uuid references auth.users (id) on delete set null,
  updated_by          uuid references auth.users (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             int not null default 1,
  deleted_at          timestamptz,
  constraint planner_events_time_order check (ends_at >= starts_at),
  constraint planner_events_max_duration check (ends_at - starts_at <= interval '366 days')
);
create index planner_events_ws_range_idx on public.planner_events (workspace_id, starts_at, ends_at);
create index planner_events_ws_updated_idx on public.planner_events (workspace_id, updated_at);

-- -----------------------------------------------------------------------------
-- planner_tasks
-- -----------------------------------------------------------------------------
create table public.planner_tasks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 1 and 200),
  description  text not null default '' check (char_length(description) <= 10000),
  status       public.task_status not null default 'todo',
  priority     public.task_priority not null default 'medium',
  start_date   date,
  due_date     date,
  due_time     time,
  category_id  uuid references public.planner_categories (id) on delete set null,
  assignee_id  uuid references auth.users (id) on delete set null,
  event_id     uuid references public.planner_events (id) on delete set null,
  completed_at timestamptz,
  sort_order   double precision not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz,
  constraint planner_tasks_dates check (start_date is null or due_date is null or start_date <= due_date),
  constraint planner_tasks_time_needs_date check (due_time is null or due_date is not null)
);
create index planner_tasks_ws_updated_idx on public.planner_tasks (workspace_id, updated_at);
create index planner_tasks_ws_due_idx on public.planner_tasks (workspace_id, due_date);

-- -----------------------------------------------------------------------------
-- reminders (pessoais: visíveis apenas para quem criou)
-- -----------------------------------------------------------------------------
create table public.reminders (
  id              uuid primary key default gen_random_uuid(),
  workspace_id    uuid not null references public.workspaces (id) on delete cascade,
  title           text not null check (char_length(btrim(title)) between 1 and 200),
  notes           text not null default '' check (char_length(notes) <= 5000),
  remind_at       timestamptz not null,
  recurrence_rule text check (recurrence_rule is null or char_length(recurrence_rule) <= 500),
  event_id        uuid references public.planner_events (id) on delete cascade,
  task_id         uuid references public.planner_tasks (id) on delete cascade,
  completed_at    timestamptz,
  created_by      uuid references auth.users (id) on delete cascade,
  updated_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  version         int not null default 1,
  deleted_at      timestamptz
);
create index reminders_owner_updated_idx on public.reminders (created_by, updated_at);

-- -----------------------------------------------------------------------------
-- Triggers: auditoria, versão, workspace imutável
-- -----------------------------------------------------------------------------
create trigger planner_categories_audit before insert or update on public.planner_categories
  for each row execute function private.set_audit_fields();
create trigger planner_events_audit before insert or update on public.planner_events
  for each row execute function private.set_audit_fields();
create trigger planner_tasks_audit before insert or update on public.planner_tasks
  for each row execute function private.set_audit_fields();
create trigger reminders_audit before insert or update on public.reminders
  for each row execute function private.set_audit_fields();

create trigger planner_categories_ws_immutable before update on public.planner_categories
  for each row execute function private.prevent_workspace_change();
create trigger planner_events_ws_immutable before update on public.planner_events
  for each row execute function private.prevent_workspace_change();
create trigger planner_tasks_ws_immutable before update on public.planner_tasks
  for each row execute function private.prevent_workspace_change();
create trigger reminders_ws_immutable before update on public.reminders
  for each row execute function private.prevent_workspace_change();

-- Referências precisam pertencer ao mesmo workspace (e responsáveis devem ser membros).
create or replace function private.validate_workspace_refs()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_json jsonb := to_jsonb(new);
  v_ref uuid;
begin
  v_ref := (v_json ->> 'category_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.planner_categories where id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'Categoria de outro workspace' using errcode = '23503';
  end if;

  v_ref := (v_json ->> 'event_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.planner_events where id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'Evento de outro workspace' using errcode = '23503';
  end if;

  v_ref := (v_json ->> 'task_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.planner_tasks where id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'Tarefa de outro workspace' using errcode = '23503';
  end if;

  v_ref := (v_json ->> 'recurrence_parent_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.planner_events where id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'Série de outro workspace' using errcode = '23503';
  end if;

  v_ref := (v_json ->> 'assignee_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.workspace_members where user_id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'O responsável precisa ser membro do workspace' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger planner_events_refs before insert or update on public.planner_events
  for each row execute function private.validate_workspace_refs();
create trigger planner_tasks_refs before insert or update on public.planner_tasks
  for each row execute function private.validate_workspace_refs();
create trigger reminders_refs before insert or update on public.reminders
  for each row execute function private.validate_workspace_refs();

-- Conclusão de tarefas: completed_at acompanha o status.
create or replace function private.sync_task_completion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' and new.completed_at is null then
    new.completed_at := now();
  elsif new.status <> 'done' then
    new.completed_at := null;
  end if;
  return new;
end;
$$;

create trigger planner_tasks_completion before insert or update on public.planner_tasks
  for each row execute function private.sync_task_completion();

-- Excluir uma série exclui também as ocorrências editadas isoladamente.
create or replace function private.cascade_event_soft_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    update public.planner_events
       set deleted_at = new.deleted_at
     where recurrence_parent_id = new.id and deleted_at is null;
  end if;
  return new;
end;
$$;

create trigger planner_events_cascade_delete after update of deleted_at on public.planner_events
  for each row execute function private.cascade_event_soft_delete();

-- -----------------------------------------------------------------------------
-- RLS
-- Leitura: membros do workspace (inclui tombstones, para reconciliação).
-- Escrita: editor ou superior. Lembretes: somente o próprio usuário.
-- DELETE físico não é permitido ao cliente: exclusão = deleted_at.
-- -----------------------------------------------------------------------------
alter table public.planner_categories enable row level security;
alter table public.planner_events enable row level security;
alter table public.planner_tasks enable row level security;
alter table public.reminders enable row level security;

revoke all on public.planner_categories, public.planner_events, public.planner_tasks, public.reminders
  from anon, authenticated;
grant select, insert, update on public.planner_categories, public.planner_events, public.planner_tasks,
  public.reminders to authenticated;

-- Colunas protegidas (auditoria, versão, workspace) não são atualizáveis pelo cliente.
revoke update on public.planner_categories, public.planner_events, public.planner_tasks, public.reminders
  from authenticated;
grant update (name, color, kind, sort_order, deleted_at) on public.planner_categories to authenticated;
grant update (title, description, location, starts_at, ends_at, all_day, timezone, recurrence_rule,
  recurrence_exdates, recurrence_parent_id, original_start, category_id, color, reminder_minutes, attendees,
  deleted_at) on public.planner_events to authenticated;
grant update (title, description, status, priority, start_date, due_date, due_time, category_id, assignee_id,
  event_id, completed_at, sort_order, deleted_at) on public.planner_tasks to authenticated;
grant update (title, notes, remind_at, recurrence_rule, event_id, task_id, completed_at, deleted_at)
  on public.reminders to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['planner_categories', 'planner_events', 'planner_tasks'] loop
    execute format(
      'create policy %1$s_select on public.%1$I for select to authenticated
         using (private.is_workspace_member(workspace_id))', t);
    execute format(
      'create policy %1$s_insert on public.%1$I for insert to authenticated
         with check (private.has_workspace_role(workspace_id, ''editor''))', t);
    execute format(
      'create policy %1$s_update on public.%1$I for update to authenticated
         using (private.has_workspace_role(workspace_id, ''editor''))
         with check (private.has_workspace_role(workspace_id, ''editor''))', t);
  end loop;
end;
$$;

create policy reminders_select on public.reminders
  for select to authenticated
  using (created_by = (select auth.uid()) and private.is_workspace_member(workspace_id));

create policy reminders_insert on public.reminders
  for insert to authenticated
  with check (private.is_workspace_member(workspace_id));

create policy reminders_update on public.reminders
  for update to authenticated
  using (created_by = (select auth.uid()) and private.is_workspace_member(workspace_id))
  with check (created_by = (select auth.uid()) and private.is_workspace_member(workspace_id));

-- -----------------------------------------------------------------------------
-- Sincronização idempotente
-- -----------------------------------------------------------------------------
create table public.sync_receipts (
  operation_id uuid primary key,
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entity_type  text not null,
  entity_id    uuid not null,
  result       jsonb not null,
  created_at   timestamptz not null default now()
);
create index sync_receipts_user_idx on public.sync_receipts (user_id, created_at);

alter table public.sync_receipts enable row level security;
revoke all on public.sync_receipts from anon, authenticated;
grant select, insert on public.sync_receipts to authenticated;

create policy sync_receipts_select on public.sync_receipts
  for select to authenticated using (user_id = (select auth.uid()));
create policy sync_receipts_insert on public.sync_receipts
  for insert to authenticated with check (user_id = (select auth.uid()));

-- Colunas que cada entidade aceita via sincronização (lista branca).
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
      'category_id', 'assignee_id', 'event_id', 'sort_order']
    when 'reminder' then array['title', 'notes', 'remind_at', 'recurrence_rule', 'event_id', 'task_id',
      'completed_at']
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
  end;
$$;

grant execute on function private.sync_columns(text) to authenticated;
grant execute on function private.sync_table(text) to authenticated;

/**
 * Aplica UMA operação da outbox de forma idempotente e com versionamento otimista.
 * SECURITY INVOKER: todas as policies RLS do usuário continuam valendo.
 *
 * Retorno (jsonb):
 *   { status: 'applied', version, record }
 *   { status: 'conflict', remote }            -- versão-base diferente da atual
 *   { status: 'rejected', message, code }     -- permissão, validação ou inexistente
 * Repetir o mesmo operation_id devolve o mesmo resultado sem reaplicar.
 */
create or replace function public.apply_operation(
  p_operation_id uuid,
  p_entity_type text,
  p_operation_type text,
  p_entity_id uuid,
  p_workspace_id uuid,
  p_base_version int,
  p_payload jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_existing jsonb;
  v_table text := private.sync_table(p_entity_type);
  v_columns text[] := private.sync_columns(p_entity_type);
  v_cols text[];
  v_set text;
  v_insert_cols text;
  v_select_cols text;
  v_record jsonb;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado' using errcode = '28000';
  end if;

  select result into v_existing from public.sync_receipts where operation_id = p_operation_id;
  if found then
    return v_existing;
  end if;

  if v_table is null or p_operation_type not in ('create', 'update', 'delete') then
    return jsonb_build_object('status', 'rejected', 'message', 'Operação inválida', 'code', '22023');
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    p_payload := '{}'::jsonb;
  end if;

  -- Só colunas da lista branca presentes no payload.
  select coalesce(array_agg(c), '{}') into v_cols from unnest(v_columns) c where p_payload ? c;

  begin
    if p_operation_type = 'create' then
      v_insert_cols := array_to_string(array(select format('%I', c) from unnest(v_cols) c), ', ');
      v_select_cols := array_to_string(array(select format('r.%I', c) from unnest(v_cols) c), ', ');
      execute format(
        'insert into public.%I (id, workspace_id%s) select $1, $2%s from jsonb_populate_record(null::public.%I, $3) r
         on conflict (id) do nothing returning to_jsonb(%I.*)',
        v_table,
        case when v_insert_cols <> '' then ', ' || v_insert_cols else '' end,
        case when v_select_cols <> '' then ', ' || v_select_cols else '' end,
        v_table, v_table)
      into v_record using p_entity_id, p_workspace_id, p_payload;

      if v_record is null then
        -- Já existia (reenvio sem recibo): devolve o estado atual se visível.
        execute format('select to_jsonb(t.*) from public.%I t where t.id = $1', v_table) into v_record using p_entity_id;
        if v_record is null or (v_record ->> 'workspace_id')::uuid is distinct from p_workspace_id then
          v_result := jsonb_build_object('status', 'rejected', 'message', 'Identificador já utilizado', 'code', '23505');
        else
          v_result := jsonb_build_object('status', 'applied', 'version', (v_record ->> 'version')::int, 'record', v_record);
        end if;
      else
        v_result := jsonb_build_object('status', 'applied', 'version', (v_record ->> 'version')::int, 'record', v_record);
      end if;

    else
      if p_operation_type = 'delete' then
        v_set := 'deleted_at = now()';
      else
        if cardinality(v_cols) = 0 then
          return jsonb_build_object('status', 'rejected', 'message', 'Nada para atualizar', 'code', '22023');
        end if;
        v_set := array_to_string(array(select format('%1$I = r.%1$I', c) from unnest(v_cols) c), ', ');
      end if;

      execute format(
        'update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $1) r
         where t.id = $2 and t.workspace_id = $3 and t.deleted_at is null and ($4::int is null or t.version = $4)
         returning to_jsonb(t.*)',
        v_table, v_set)
      into v_record using p_payload, p_entity_id, p_workspace_id, p_base_version;

      if v_record is not null then
        v_result := jsonb_build_object('status', 'applied', 'version', (v_record ->> 'version')::int, 'record', v_record);
      else
        execute format('select to_jsonb(t.*) from public.%I t where t.id = $1', v_table) into v_record using p_entity_id;
        if v_record is null then
          v_result := jsonb_build_object('status', 'rejected', 'message', 'Registro não encontrado ou sem acesso', 'code', 'P0002');
        elsif v_record ->> 'deleted_at' is not null then
          v_result := case when p_operation_type = 'delete'
            then jsonb_build_object('status', 'applied', 'version', (v_record ->> 'version')::int, 'record', v_record)
            else jsonb_build_object('status', 'conflict', 'remote', v_record, 'message', 'O registro foi excluído em outro dispositivo')
          end;
        elsif (v_record ->> 'version')::int is distinct from p_base_version then
          v_result := jsonb_build_object('status', 'conflict', 'remote', v_record, 'message', 'O registro foi alterado em outro dispositivo');
        else
          v_result := jsonb_build_object('status', 'rejected', 'message', 'Você não tem permissão para editar', 'code', '42501');
        end if;
      end if;
    end if;
  exception
    when insufficient_privilege or check_violation or foreign_key_violation or not_null_violation
      or invalid_text_representation or invalid_datetime_format or datetime_field_overflow
      or string_data_right_truncation or unique_violation or raise_exception then
      v_result := jsonb_build_object('status', 'rejected', 'message', sqlerrm, 'code', sqlstate);
  end;

  insert into public.sync_receipts (operation_id, user_id, entity_type, entity_id, result)
  values (p_operation_id, auth.uid(), p_entity_type, p_entity_id, v_result);

  return v_result;
end;
$$;

revoke all on function public.apply_operation(uuid, text, text, uuid, uuid, int, jsonb) from public, anon;
grant execute on function public.apply_operation(uuid, text, text, uuid, uuid, int, jsonb) to authenticated;

-- Realtime (apenas notificação; a reconciliação lê as tabelas com RLS).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.planner_categories, public.planner_events,
      public.planner_tasks, public.reminders;
  end if;
end;
$$;
