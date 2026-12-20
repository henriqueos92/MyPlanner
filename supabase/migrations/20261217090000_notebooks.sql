-- =============================================================================
-- My Planner — Migration 004: Cadernos digitais e escrita manual
-- Workspace → Caderno → Página → (texto, traços vetoriais, imagens).
-- Traços são independentes (merge natural entre dispositivos) e versionados.
-- =============================================================================

create type public.page_background as enum ('blank', 'lined', 'grid', 'dotted');

create table public.notebooks (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  title        text not null check (char_length(btrim(title)) between 1 and 120),
  description  text not null default '' check (char_length(description) <= 1000),
  color        text not null default '#A3B5A5' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  category_id  uuid references public.planner_categories (id) on delete set null,
  sort_order   double precision not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz
);
create index notebooks_ws_updated_idx on public.notebooks (workspace_id, updated_at);

create table public.notebook_pages (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  notebook_id  uuid not null references public.notebooks (id) on delete cascade,
  title        text not null default '' check (char_length(title) <= 200),
  body         text not null default '' check (char_length(body) <= 200000),
  background   public.page_background not null default 'lined',
  width        int not null default 1000 check (width between 200 and 10000),
  height       int not null default 1414 check (height between 200 and 20000),
  sort_order   double precision not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz
);
create index notebook_pages_ws_updated_idx on public.notebook_pages (workspace_id, updated_at);
create index notebook_pages_notebook_idx on public.notebook_pages (notebook_id, sort_order);

-- Pontos: [[x, y, pressão, tempo_ms_relativo], ...] em coordenadas lógicas da página.
create table public.notebook_strokes (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  page_id      uuid not null references public.notebook_pages (id) on delete cascade,
  tool         text not null check (tool in ('pen', 'highlighter', 'eraser')),
  color        text not null check (color ~ '^#[0-9A-Fa-f]{6}$'),
  width        real not null check (width > 0 and width <= 200),
  points       jsonb not null check (jsonb_typeof(points) = 'array' and jsonb_array_length(points) between 1 and 20000),
  sort_order   double precision not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz
);
create index notebook_strokes_ws_updated_idx on public.notebook_strokes (workspace_id, updated_at);
create index notebook_strokes_page_idx on public.notebook_strokes (page_id, sort_order);

-- Elementos posicionados na página (imagens).
create table public.notebook_items (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  page_id      uuid not null references public.notebook_pages (id) on delete cascade,
  kind         text not null default 'image' check (kind in ('image')),
  storage_path text not null check (char_length(storage_path) <= 500),
  mime_type    text not null default 'image/jpeg' check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
  x            real not null default 0,
  y            real not null default 0,
  w            real not null default 300 check (w > 0),
  h            real not null default 200 check (h > 0),
  sort_order   double precision not null default 0,
  created_by   uuid references auth.users (id) on delete set null,
  updated_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  deleted_at   timestamptz
);
create index notebook_items_ws_updated_idx on public.notebook_items (workspace_id, updated_at);

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['notebooks', 'notebook_pages', 'notebook_strokes', 'notebook_items'] loop
    execute format('create trigger %1$s_audit before insert or update on public.%1$I
      for each row execute function private.set_audit_fields()', t);
    execute format('create trigger %1$s_ws_immutable before update on public.%1$I
      for each row execute function private.prevent_workspace_change()', t);
  end loop;
end;
$$;

-- Validação de referências: estende a função da migration 002 com caderno e página.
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

  v_ref := (v_json ->> 'notebook_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.notebooks where id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'Caderno de outro workspace' using errcode = '23503';
  end if;

  v_ref := (v_json ->> 'page_id')::uuid;
  if v_ref is not null and not exists (
    select 1 from public.notebook_pages where id = v_ref and workspace_id = new.workspace_id
  ) then
    raise exception 'Página de outro workspace' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger notebooks_refs before insert or update on public.notebooks
  for each row execute function private.validate_workspace_refs();
create trigger notebook_pages_refs before insert or update on public.notebook_pages
  for each row execute function private.validate_workspace_refs();
create trigger notebook_strokes_refs before insert or update on public.notebook_strokes
  for each row execute function private.validate_workspace_refs();
create trigger notebook_items_refs before insert or update on public.notebook_items
  for each row execute function private.validate_workspace_refs();

-- Página não muda de caderno; traço/item não mudam de página.
create or replace function private.prevent_parent_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := to_jsonb(new);
begin
  if (n ->> 'notebook_id') is distinct from (o ->> 'notebook_id') or (n ->> 'page_id') is distinct from (o ->> 'page_id') then
    raise exception 'O vínculo com o caderno/página é imutável' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger notebook_pages_parent before update on public.notebook_pages
  for each row execute function private.prevent_parent_change();
create trigger notebook_strokes_parent before update on public.notebook_strokes
  for each row execute function private.prevent_parent_change();
create trigger notebook_items_parent before update on public.notebook_items
  for each row execute function private.prevent_parent_change();

-- Exclusão lógica em cascata: caderno → páginas → traços e itens.
create or replace function private.cascade_notebook_soft_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    if tg_table_name = 'notebooks' then
      update public.notebook_pages set deleted_at = new.deleted_at where notebook_id = new.id and deleted_at is null;
    else
      update public.notebook_strokes set deleted_at = new.deleted_at where page_id = new.id and deleted_at is null;
      update public.notebook_items set deleted_at = new.deleted_at where page_id = new.id and deleted_at is null;
    end if;
  end if;
  return new;
end;
$$;

create trigger notebooks_cascade_delete after update of deleted_at on public.notebooks
  for each row execute function private.cascade_notebook_soft_delete();
create trigger notebook_pages_cascade_delete after update of deleted_at on public.notebook_pages
  for each row execute function private.cascade_notebook_soft_delete();

-- -----------------------------------------------------------------------------
-- RLS (mesma regra do conteúdo: membros leem, editor+ escreve, sem DELETE físico)
-- -----------------------------------------------------------------------------
alter table public.notebooks enable row level security;
alter table public.notebook_pages enable row level security;
alter table public.notebook_strokes enable row level security;
alter table public.notebook_items enable row level security;

revoke all on public.notebooks, public.notebook_pages, public.notebook_strokes, public.notebook_items from anon, authenticated;
grant select, insert on public.notebooks, public.notebook_pages, public.notebook_strokes, public.notebook_items to authenticated;
grant update (title, description, color, category_id, sort_order, deleted_at) on public.notebooks to authenticated;
grant update (title, body, background, width, height, sort_order, deleted_at) on public.notebook_pages to authenticated;
grant update (tool, color, width, points, sort_order, deleted_at) on public.notebook_strokes to authenticated;
grant update (x, y, w, h, sort_order, deleted_at) on public.notebook_items to authenticated;

do $$
declare
  t text;
begin
  foreach t in array array['notebooks', 'notebook_pages', 'notebook_strokes', 'notebook_items'] loop
    execute format('create policy %1$s_select on public.%1$I for select to authenticated
       using (private.is_workspace_member(workspace_id))', t);
    execute format('create policy %1$s_insert on public.%1$I for insert to authenticated
       with check (private.has_workspace_role(workspace_id, ''editor''))', t);
    execute format('create policy %1$s_update on public.%1$I for update to authenticated
       using (private.has_workspace_role(workspace_id, ''editor''))
       with check (private.has_workspace_role(workspace_id, ''editor''))', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Sincronização: novas entidades e envio em lote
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
      'category_id', 'assignee_id', 'event_id', 'sort_order']
    when 'reminder' then array['title', 'notes', 'remind_at', 'recurrence_rule', 'event_id', 'task_id',
      'completed_at']
    when 'notebook' then array['title', 'description', 'color', 'category_id', 'sort_order']
    when 'page' then array['notebook_id', 'title', 'body', 'background', 'width', 'height', 'sort_order']
    when 'stroke' then array['page_id', 'tool', 'color', 'width', 'points', 'sort_order']
    when 'item' then array['page_id', 'kind', 'storage_path', 'mime_type', 'x', 'y', 'w', 'h', 'sort_order']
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
  end;
$$;


-- -----------------------------------------------------------------------------
-- apply_operation v2: acrescenta 'restore' (desfazer exclusão do mesmo registro,
-- ex.: desfazer a borracha). Substitui a versão da migration 002.
-- -----------------------------------------------------------------------------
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

  if v_table is null or p_operation_type not in ('create', 'update', 'delete', 'restore') then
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
      elsif p_operation_type = 'restore' then
        v_set := 'deleted_at = null';
      else
        if cardinality(v_cols) = 0 then
          return jsonb_build_object('status', 'rejected', 'message', 'Nada para atualizar', 'code', '22023');
        end if;
        v_set := array_to_string(array(select format('%1$I = r.%1$I', c) from unnest(v_cols) c), ', ');
      end if;

      execute format(
        'update public.%1$I t set %2$s from jsonb_populate_record(null::public.%1$I, $1) r
         where t.id = $2 and t.workspace_id = $3
           and (case when $5 then t.deleted_at is not null else t.deleted_at is null end)
           and ($4::int is null or t.version = $4)
         returning to_jsonb(t.*)',
        v_table, v_set)
      into v_record using p_payload, p_entity_id, p_workspace_id, p_base_version, p_operation_type = 'restore';

      if v_record is not null then
        v_result := jsonb_build_object('status', 'applied', 'version', (v_record ->> 'version')::int, 'record', v_record);
      else
        execute format('select to_jsonb(t.*) from public.%I t where t.id = $1', v_table) into v_record using p_entity_id;
        if v_record is null then
          v_result := jsonb_build_object('status', 'rejected', 'message', 'Registro não encontrado ou sem acesso', 'code', 'P0002');
        elsif p_operation_type = 'restore' and v_record ->> 'deleted_at' is null then
          -- Já restaurado: idempotente.
          v_result := jsonb_build_object('status', 'applied', 'version', (v_record ->> 'version')::int, 'record', v_record);
        elsif p_operation_type <> 'restore' and v_record ->> 'deleted_at' is not null then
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


/**
 * Aplica várias operações em uma chamada (ex.: dezenas de traços). Cada operação
 * mantém idempotência e isolamento de erros de apply_operation; o retorno é a
 * lista de resultados na mesma ordem.
 */
create or replace function public.apply_operations(p_operations jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  op jsonb;
  results jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p_operations) <> 'array' or jsonb_array_length(p_operations) > 200 then
    raise exception 'Lote inválido (máximo 200 operações)' using errcode = '22023';
  end if;
  for op in select value from jsonb_array_elements(p_operations) loop
    results := results || jsonb_build_array(public.apply_operation(
      (op ->> 'operation_id')::uuid,
      op ->> 'entity_type',
      op ->> 'operation_type',
      (op ->> 'entity_id')::uuid,
      (op ->> 'workspace_id')::uuid,
      (op ->> 'base_version')::int,
      coalesce(op -> 'payload', '{}'::jsonb)
    ));
  end loop;
  return results;
end;
$$;

revoke all on function public.apply_operations(jsonb) from public, anon;
grant execute on function public.apply_operations(jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- Storage: imagens dos cadernos (bucket privado)
-- Caminho: <workspace_id>/<page_id>/<arquivo>
-- -----------------------------------------------------------------------------
create or replace function private.try_uuid(p_value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_value::uuid;
exception when others then
  return null;
end;
$$;
grant execute on function private.try_uuid(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('notebook-media', 'notebook-media', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;

create policy notebook_media_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'notebook-media'
    and private.is_workspace_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy notebook_media_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'notebook-media'
    and private.has_workspace_role(private.try_uuid((storage.foldername(name))[1]), 'editor')
  );

create policy notebook_media_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'notebook-media'
    and private.has_workspace_role(private.try_uuid((storage.foldername(name))[1]), 'editor')
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.notebooks, public.notebook_pages, public.notebook_strokes,
      public.notebook_items;
  end if;
end;
$$;
