-- =============================================================================
-- My Planner — Migration 003: Integração Microsoft Outlook (Graph)
--
-- * Várias contas Microsoft por usuário (pessoais e corporativas).
-- * Tokens criptografados (AES-GCM nas Edge Functions) em schema PRIVADO,
--   acessíveis somente via RPCs restritas ao service_role.
-- * Eventos externos guardam sempre a origem (conta + calendário + id externo).
-- * O usuário lê apenas os próprios dados; escrita de eventos externos só pelo backend.
-- =============================================================================

create type public.account_kind as enum ('personal', 'work');
create type public.connection_status as enum ('active', 'needs_reauth', 'error');

-- -----------------------------------------------------------------------------
-- connected_accounts
-- -----------------------------------------------------------------------------
create table public.connected_accounts (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users (id) on delete cascade,
  provider            text not null default 'microsoft' check (provider = 'microsoft'),
  provider_account_id text not null,                 -- oid (corporativa) ou sub (pessoal)
  tenant_id           text,
  email               text not null default '',
  display_name        text not null default '',
  label               text not null default '' check (char_length(label) <= 60),
  account_kind        public.account_kind not null,
  color               text not null default '#BBC9D2' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  scopes              text[] not null default '{}',
  can_write           boolean not null default false,
  status              public.connection_status not null default 'active',
  last_error          text,
  last_synced_at      timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version             int not null default 1,
  unique (user_id, provider, provider_account_id)
);

create trigger connected_accounts_touch before insert or update on public.connected_accounts
  for each row execute function private.touch_row();

-- -----------------------------------------------------------------------------
-- external_calendars
-- -----------------------------------------------------------------------------
create table public.external_calendars (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  connected_account_id uuid not null references public.connected_accounts (id) on delete cascade,
  external_calendar_id text not null,
  name                 text not null default '',
  color                text not null default '#BBC9D2' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  provider_color       text,
  owner_email          text not null default '',
  is_default           boolean not null default false,
  can_edit             boolean not null default false,
  is_selected          boolean not null default false,  -- sincronizar e exibir
  sync_status          text not null default 'idle' check (sync_status in ('idle', 'syncing', 'ok', 'error')),
  sync_error           text,
  last_synced_at       timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  version              int not null default 1,
  unique (connected_account_id, external_calendar_id)
);
create index external_calendars_user_idx on public.external_calendars (user_id);

create trigger external_calendars_touch before insert or update on public.external_calendars
  for each row execute function private.touch_row();

-- -----------------------------------------------------------------------------
-- external_events (ocorrências já expandidas pelo calendarView)
-- -----------------------------------------------------------------------------
create table public.external_events (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null references auth.users (id) on delete cascade,
  connected_account_id uuid not null references public.connected_accounts (id) on delete cascade,
  external_calendar_id uuid not null references public.external_calendars (id) on delete cascade,
  provider             text not null default 'microsoft',
  external_event_id    text not null,
  series_master_id     text,
  ical_uid             text,
  event_type           text not null default 'singleInstance',
  title                text not null default '',
  location             text not null default '',
  description          text not null default '',
  starts_at            timestamptz not null,
  ends_at              timestamptz not null,
  all_day              boolean not null default false,
  timezone             text not null default 'UTC',
  is_cancelled         boolean not null default false,
  show_as              text,
  organizer            jsonb,
  attendees            jsonb not null default '[]'::jsonb,
  web_link             text,
  online_meeting_url   text,
  change_key           text,
  original_updated_at  timestamptz,
  sync_status          text not null default 'synced' check (sync_status in ('synced', 'pending', 'error')),
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  version              int not null default 1,
  deleted_at           timestamptz,
  unique (external_calendar_id, external_event_id)
);
create index external_events_user_updated_idx on public.external_events (user_id, updated_at);
create index external_events_range_idx on public.external_events (external_calendar_id, starts_at, ends_at);

create trigger external_events_touch before insert or update on public.external_events
  for each row execute function private.touch_row();

-- -----------------------------------------------------------------------------
-- calendar_preferences (filtros de origem da agenda, por usuário)
-- -----------------------------------------------------------------------------
create table public.calendar_preferences (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  source_mode        text not null default 'all'
                       check (source_mode in ('all', 'personal', 'work', 'planner', 'custom')),
  hidden_source_ids  text[] not null default '{}' check (cardinality(hidden_source_ids) <= 200),
  default_destination text,  -- 'planner' ou external_calendars.id
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  version            int not null default 1
);

create trigger calendar_preferences_touch before insert or update on public.calendar_preferences
  for each row execute function private.touch_row();

-- -----------------------------------------------------------------------------
-- Schema privado: tokens, estado OAuth, estado de sincronização, recibos de escrita
-- -----------------------------------------------------------------------------
create table private.microsoft_tokens (
  connected_account_id uuid primary key references public.connected_accounts (id) on delete cascade,
  refresh_token_enc    text not null,
  access_token_enc     text,
  access_expires_at    timestamptz,
  updated_at           timestamptz not null default now()
);

create table private.oauth_states (
  state         text primary key,
  user_id       uuid not null references auth.users (id) on delete cascade,
  code_verifier text not null,
  account_kind  public.account_kind not null,
  label         text not null default '',
  want_write    boolean not null default false,
  return_path   text not null default '/configuracoes/contas',
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '10 minutes'
);

create table private.calendar_sync_state (
  external_calendar_id uuid primary key references public.external_calendars (id) on delete cascade,
  delta_link           text,
  next_link            text,   -- retomada de sincronização interrompida
  full_sync_started_at timestamptz,  -- sincronização completa em andamento (remoção de órfãos ao final)
  window_start         timestamptz,
  window_end           timestamptz,
  subscription_id      text unique,
  subscription_expires_at timestamptz,
  client_state         text,
  updated_at           timestamptz not null default now()
);

create table private.outlook_write_receipts (
  operation_id uuid primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  result       jsonb not null,
  created_at   timestamptz not null default now()
);

revoke all on all tables in schema private from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RLS das tabelas públicas
-- -----------------------------------------------------------------------------
alter table public.connected_accounts enable row level security;
alter table public.external_calendars enable row level security;
alter table public.external_events enable row level security;
alter table public.calendar_preferences enable row level security;

revoke all on public.connected_accounts, public.external_calendars, public.external_events,
  public.calendar_preferences from anon, authenticated;

grant select on public.connected_accounts, public.external_calendars, public.external_events to authenticated;
grant update (label, account_kind, color) on public.connected_accounts to authenticated;
grant update (color, is_selected) on public.external_calendars to authenticated;
grant select, insert, update on public.calendar_preferences to authenticated;

create policy connected_accounts_select on public.connected_accounts
  for select to authenticated using (user_id = (select auth.uid()));
create policy connected_accounts_update on public.connected_accounts
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy external_calendars_select on public.external_calendars
  for select to authenticated using (user_id = (select auth.uid()));
create policy external_calendars_update on public.external_calendars
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy external_events_select on public.external_events
  for select to authenticated using (user_id = (select auth.uid()));

create policy calendar_preferences_select on public.calendar_preferences
  for select to authenticated using (user_id = (select auth.uid()));
create policy calendar_preferences_insert on public.calendar_preferences
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy calendar_preferences_update on public.calendar_preferences
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- O calendário e o evento herdam o dono da conta (defesa contra inconsistência no backend).
create or replace function private.inherit_account_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select user_id into v_owner from public.connected_accounts where id = new.connected_account_id;
  if v_owner is null then
    raise exception 'Conta conectada inexistente' using errcode = '23503';
  end if;
  new.user_id := v_owner;
  return new;
end;
$$;

-- O evento precisa estar num calendário da mesma conta.
create or replace function private.check_event_calendar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.external_calendars
    where id = new.external_calendar_id and connected_account_id = new.connected_account_id
  ) then
    raise exception 'Calendário não pertence à conta' using errcode = '23503';
  end if;
  return new;
end;
$$;

create trigger external_calendars_owner before insert or update on public.external_calendars
  for each row execute function private.inherit_account_owner();
create trigger external_events_owner before insert or update on public.external_events
  for each row execute function private.inherit_account_owner();
create trigger external_events_calendar before insert or update on public.external_events
  for each row execute function private.check_event_calendar();

-- -----------------------------------------------------------------------------
-- RPCs do backend (somente service_role): acesso ao schema privado
-- -----------------------------------------------------------------------------
create or replace function public.ms_oauth_state_put(
  p_state text, p_user_id uuid, p_code_verifier text, p_account_kind public.account_kind,
  p_label text, p_want_write boolean, p_return_path text
) returns void language sql security definer set search_path = '' as $$
  delete from private.oauth_states where expires_at < now();
  insert into private.oauth_states (state, user_id, code_verifier, account_kind, label, want_write, return_path)
  values (p_state, p_user_id, p_code_verifier, p_account_kind, left(coalesce(p_label, ''), 60), p_want_write,
          case when p_return_path ~ '^/[A-Za-z0-9/_?=&-]*$' then p_return_path else '/configuracoes/contas' end);
$$;

-- Consome o estado (uso único). Retorna vazio se inexistente ou expirado.
create or replace function public.ms_oauth_state_take(p_state text)
returns setof private.oauth_states language sql security definer set search_path = '' as $$
  delete from private.oauth_states where state = p_state and expires_at >= now() returning *;
$$;

create or replace function public.ms_tokens_put(
  p_account_id uuid, p_refresh_enc text, p_access_enc text, p_access_expires_at timestamptz
) returns void language sql security definer set search_path = '' as $$
  insert into private.microsoft_tokens (connected_account_id, refresh_token_enc, access_token_enc, access_expires_at)
  values (p_account_id, p_refresh_enc, p_access_enc, p_access_expires_at)
  on conflict (connected_account_id) do update
    set refresh_token_enc = excluded.refresh_token_enc,
        access_token_enc = excluded.access_token_enc,
        access_expires_at = excluded.access_expires_at,
        updated_at = now();
$$;

create or replace function public.ms_tokens_get(p_account_id uuid)
returns setof private.microsoft_tokens language sql stable security definer set search_path = '' as $$
  select * from private.microsoft_tokens where connected_account_id = p_account_id;
$$;

create or replace function public.ms_sync_state_get(p_calendar_id uuid)
returns setof private.calendar_sync_state language sql stable security definer set search_path = '' as $$
  select * from private.calendar_sync_state where external_calendar_id = p_calendar_id;
$$;

create or replace function public.ms_sync_state_put(p_calendar_id uuid, p_state jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into private.calendar_sync_state (external_calendar_id) values (p_calendar_id)
  on conflict (external_calendar_id) do nothing;
  update private.calendar_sync_state s set
    delta_link = case when p_state ? 'delta_link' then p_state ->> 'delta_link' else s.delta_link end,
    next_link = case when p_state ? 'next_link' then p_state ->> 'next_link' else s.next_link end,
    window_start = case when p_state ? 'window_start' then (p_state ->> 'window_start')::timestamptz else s.window_start end,
    window_end = case when p_state ? 'window_end' then (p_state ->> 'window_end')::timestamptz else s.window_end end,
    full_sync_started_at = case when p_state ? 'full_sync_started_at'
      then (p_state ->> 'full_sync_started_at')::timestamptz else s.full_sync_started_at end,
    subscription_id = case when p_state ? 'subscription_id' then p_state ->> 'subscription_id' else s.subscription_id end,
    subscription_expires_at = case when p_state ? 'subscription_expires_at'
      then (p_state ->> 'subscription_expires_at')::timestamptz else s.subscription_expires_at end,
    client_state = case when p_state ? 'client_state' then p_state ->> 'client_state' else s.client_state end,
    updated_at = now()
  where s.external_calendar_id = p_calendar_id;
end;
$$;

create or replace function public.ms_subscription_lookup(p_subscription_id text)
returns table (external_calendar_id uuid, client_state text)
language sql stable security definer set search_path = '' as $$
  select external_calendar_id, client_state from private.calendar_sync_state where subscription_id = p_subscription_id;
$$;

create or replace function public.ms_expiring_subscriptions(p_before timestamptz)
returns table (external_calendar_id uuid, subscription_id text, subscription_expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select external_calendar_id, subscription_id, subscription_expires_at
  from private.calendar_sync_state
  where subscription_id is not null and subscription_expires_at < p_before;
$$;

create or replace function public.ms_write_receipt_get(p_operation_id uuid, p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select result from private.outlook_write_receipts where operation_id = p_operation_id and user_id = p_user_id;
$$;

create or replace function public.ms_write_receipt_put(p_operation_id uuid, p_user_id uuid, p_result jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into private.outlook_write_receipts (operation_id, user_id, result)
  values (p_operation_id, p_user_id, p_result) on conflict (operation_id) do nothing;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'ms_oauth_state_put(text, uuid, text, public.account_kind, text, boolean, text)',
    'ms_oauth_state_take(text)',
    'ms_tokens_put(uuid, text, text, timestamptz)',
    'ms_tokens_get(uuid)',
    'ms_sync_state_get(uuid)',
    'ms_sync_state_put(uuid, jsonb)',
    'ms_subscription_lookup(text)',
    'ms_expiring_subscriptions(timestamptz)',
    'ms_write_receipt_get(uuid, uuid)',
    'ms_write_receipt_put(uuid, uuid, jsonb)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;

grant usage on schema private to service_role;

-- Realtime: avisa o app quando eventos externos mudarem.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.external_events, public.external_calendars,
      public.connected_accounts;
  end if;
end;
$$;
