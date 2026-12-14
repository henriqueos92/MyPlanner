-- =============================================================================
-- My Planner — Migration 001: Fundação
-- Perfis, workspaces, membros, convites, preferências e helpers de segurança.
--
-- Regras:
--   * RLS habilitado em todas as tabelas expostas ao cliente.
--   * Funções SECURITY DEFINER apenas quando necessário, com search_path vazio.
--   * Schema `private` não é exposto pela API (não está em api.schemas).
--   * Migrations aplicadas nunca são editadas: crie uma nova.
-- =============================================================================

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tipos
-- -----------------------------------------------------------------------------
create type public.workspace_type as enum ('personal', 'professional', 'shared');
create type public.workspace_role as enum ('owner', 'admin', 'editor', 'viewer');

-- -----------------------------------------------------------------------------
-- Helpers genéricos
-- -----------------------------------------------------------------------------

-- Hierarquia numérica dos papéis.
create or replace function private.role_rank(p_role public.workspace_role)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'owner'  then 4
    when 'admin'  then 3
    when 'editor' then 2
    when 'viewer' then 1
  end;
$$;

-- Campos de auditoria e versão. created_by/updated_by vêm SEMPRE do JWT,
-- impedindo falsificação pelo cliente.
create or replace function private.set_audit_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.version := 1;
    if auth.uid() is not null then
      new.created_by := auth.uid();
      new.updated_by := auth.uid();
    end if;
  else
    new.created_at := old.created_at;
    new.created_by := old.created_by;
    new.updated_at := now();
    new.version := old.version + 1;
    if auth.uid() is not null then
      new.updated_by := auth.uid();
    end if;
  end if;
  return new;
end;
$$;

-- Apenas updated_at/version (tabelas sem created_by).
create or replace function private.touch_row()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at := now();
    new.updated_at := now();
    new.version := 1;
  else
    new.created_at := old.created_at;
    new.updated_at := now();
    new.version := old.version + 1;
  end if;
  return new;
end;
$$;

-- Impede a transferência de registros entre workspaces.
create or replace function private.prevent_workspace_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    raise exception 'workspace_id é imutável' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text not null default '' check (char_length(full_name) <= 120),
  avatar_url  text check (avatar_url is null or char_length(avatar_url) <= 2048),
  timezone    text not null default 'America/Sao_Paulo' check (char_length(timezone) <= 64),
  locale      text not null default 'pt-BR' check (char_length(locale) <= 16),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);

create trigger profiles_touch
  before insert or update on public.profiles
  for each row execute function private.touch_row();

-- E-mail é controlado pelo Supabase Auth, nunca pelo cliente.
create or replace function private.protect_profile_email()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.email is distinct from old.email and current_user = 'authenticated' then
    raise exception 'O e-mail é gerenciado pela autenticação' using errcode = '42501';
  end if;
  if new.id is distinct from old.id then
    raise exception 'id é imutável' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_email
  before update on public.profiles
  for each row execute function private.protect_profile_email();

-- -----------------------------------------------------------------------------
-- workspaces
-- -----------------------------------------------------------------------------
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(btrim(name)) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  type        public.workspace_type not null default 'professional',
  color       text not null default '#536B5B' check (color ~ '^#[0-9A-Fa-f]{6}$'),
  icon        text not null default 'briefcase' check (char_length(icon) <= 40),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  created_by  uuid references auth.users (id) on delete set null,
  updated_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1,
  deleted_at  timestamptz
);

create index workspaces_owner_idx on public.workspaces (owner_id);

-- Um único workspace pessoal por usuário.
create unique index workspaces_one_personal_per_owner
  on public.workspaces (owner_id)
  where type = 'personal' and deleted_at is null;

create trigger workspaces_audit
  before insert or update on public.workspaces
  for each row execute function private.set_audit_fields();

-- -----------------------------------------------------------------------------
-- workspace_members
-- -----------------------------------------------------------------------------
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id      uuid not null references auth.users (id) on delete cascade,
  role         public.workspace_role not null,
  invited_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1,
  primary key (workspace_id, user_id)
);

create index workspace_members_user_idx on public.workspace_members (user_id);

-- Exatamente um owner por workspace.
create unique index workspace_members_one_owner
  on public.workspace_members (workspace_id)
  where role = 'owner';

create trigger workspace_members_touch
  before insert or update on public.workspace_members
  for each row execute function private.touch_row();

-- -----------------------------------------------------------------------------
-- Helpers de autorização (SECURITY DEFINER para evitar recursão de RLS)
-- -----------------------------------------------------------------------------
create or replace function private.workspace_role(p_workspace_id uuid)
returns public.workspace_role
language sql
stable
security definer
set search_path = ''
as $$
  select m.role
  from public.workspace_members m
  join public.workspaces w on w.id = m.workspace_id
  where m.workspace_id = p_workspace_id
    and m.user_id = auth.uid()
    and w.deleted_at is null;
$$;

create or replace function private.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.workspace_role(p_workspace_id) is not null;
$$;

create or replace function private.has_workspace_role(
  p_workspace_id uuid,
  p_min_role public.workspace_role
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.role_rank(private.workspace_role(p_workspace_id)) >= private.role_rank(p_min_role),
    false
  );
$$;

-- Usuários que compartilham ao menos um workspace com o usuário atual.
create or replace function private.shares_workspace_with(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.workspace_members a
    join public.workspace_members b on b.workspace_id = a.workspace_id
    join public.workspaces w on w.id = a.workspace_id and w.deleted_at is null
    where a.user_id = auth.uid()
      and b.user_id = p_user_id
  );
$$;

revoke all on all functions in schema private from public;
grant execute on function private.role_rank(public.workspace_role) to authenticated;
grant execute on function private.workspace_role(uuid) to authenticated;
grant execute on function private.is_workspace_member(uuid) to authenticated;
grant execute on function private.has_workspace_role(uuid, public.workspace_role) to authenticated;
grant execute on function private.shares_workspace_with(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Regras de integridade de workspaces
-- -----------------------------------------------------------------------------
create or replace function private.guard_workspace_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Operações internas (funções do sistema) podem ajustar owner_id.
  if coalesce(current_setting('my_planner.system_op', true), '') = 'on' then
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id then
    raise exception 'Use transfer_workspace_ownership para trocar o proprietário' using errcode = '42501';
  end if;
  if new.type is distinct from old.type
     and (old.type = 'personal' or new.type = 'personal') then
    raise exception 'O tipo do workspace pessoal não pode ser alterado' using errcode = '42501';
  end if;
  if new.deleted_at is distinct from old.deleted_at then
    raise exception 'Use delete_workspace para excluir' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger workspaces_guard
  before update on public.workspaces
  for each row execute function private.guard_workspace_update();

-- Regras de membros: protege o owner e impede escalonamento de privilégios.
create or replace function private.guard_member_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_actor_rank int;
begin
  if coalesce(current_setting('my_planner.system_op', true), '') = 'on'
     or auth.uid() is null then
    return coalesce(new, old);
  end if;

  v_actor_rank := coalesce(private.role_rank(private.workspace_role(coalesce(new.workspace_id, old.workspace_id))), 0);

  if tg_op = 'INSERT' then
    raise exception 'Membros entram apenas por convite' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' then
    if new.workspace_id is distinct from old.workspace_id or new.user_id is distinct from old.user_id then
      raise exception 'Membro não pode ser movido' using errcode = '42501';
    end if;
    if old.role = 'owner' or new.role = 'owner' then
      raise exception 'O proprietário só muda por transferência' using errcode = '42501';
    end if;
    if old.user_id = auth.uid() then
      raise exception 'Não é possível alterar o próprio papel' using errcode = '42501';
    end if;
    if private.role_rank(new.role) > v_actor_rank or private.role_rank(old.role) > v_actor_rank then
      raise exception 'Permissão insuficiente para este papel' using errcode = '42501';
    end if;
    return new;
  end if;

  -- DELETE
  if old.role = 'owner' then
    raise exception 'O proprietário não pode ser removido' using errcode = '42501';
  end if;
  if old.user_id <> auth.uid() and private.role_rank(old.role) > v_actor_rank then
    raise exception 'Permissão insuficiente para remover este membro' using errcode = '42501';
  end if;
  return old;
end;
$$;

create trigger workspace_members_guard
  before insert or update or delete on public.workspace_members
  for each row execute function private.guard_member_change();

-- -----------------------------------------------------------------------------
-- workspace_invitations
-- O token nunca é armazenado em texto puro (apenas hash SHA-256).
-- -----------------------------------------------------------------------------
create table public.workspace_invitations (
  id           uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email        text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 320),
  role         public.workspace_role not null check (role <> 'owner'),
  token_hash   text not null unique,
  invited_by   uuid references auth.users (id) on delete set null,
  expires_at   timestamptz not null default now() + interval '7 days',
  accepted_at  timestamptz,
  accepted_by  uuid references auth.users (id) on delete set null,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);

create index workspace_invitations_ws_idx on public.workspace_invitations (workspace_id);

-- -----------------------------------------------------------------------------
-- planner_settings (preferências por usuário)
-- -----------------------------------------------------------------------------
create table public.planner_settings (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  theme              text not null default 'system' check (theme in ('light', 'dark', 'system')),
  accent             text not null default 'sage' check (char_length(accent) <= 32),
  active_workspace_id uuid references public.workspaces (id) on delete set null,
  week_starts_on     int not null default 0 check (week_starts_on between 0 and 6),
  preferences        jsonb not null default '{}'::jsonb check (jsonb_typeof(preferences) = 'object'),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  version            int not null default 1
);

create trigger planner_settings_touch
  before insert or update on public.planner_settings
  for each row execute function private.touch_row();

-- -----------------------------------------------------------------------------
-- Novo usuário: perfil + workspace pessoal + preferências
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace_id uuid;
begin
  perform set_config('my_planner.system_op', 'on', true);

  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120)
  );

  insert into public.workspaces (name, type, color, icon, owner_id, created_by, updated_by)
  values ('Pessoal', 'personal', '#536B5B', 'user', new.id, new.id, new.id)
  returning id into v_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_workspace_id, new.id, 'owner');

  insert into public.planner_settings (user_id, active_workspace_id)
  values (new.id, v_workspace_id);

  perform set_config('my_planner.system_op', 'off', true);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- Mantém o e-mail do perfil em sincronia com o Auth.
create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function private.handle_user_email_change();

-- -----------------------------------------------------------------------------
-- RPCs públicas (validam permissões internamente)
-- -----------------------------------------------------------------------------

-- Cria workspace e registra o criador como owner de forma atômica.
create or replace function public.create_workspace(
  p_name text,
  p_type public.workspace_type default 'professional',
  p_color text default '#536B5B',
  p_icon text default 'briefcase',
  p_description text default ''
)
returns public.workspaces
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado' using errcode = '28000';
  end if;
  if p_type = 'personal' then
    raise exception 'O workspace pessoal é criado automaticamente' using errcode = '22023';
  end if;

  perform set_config('my_planner.system_op', 'on', true);

  insert into public.workspaces (name, type, color, icon, description, owner_id)
  values (btrim(p_name), p_type, p_color, p_icon, coalesce(p_description, ''), auth.uid())
  returning * into v_ws;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_ws.id, auth.uid(), 'owner');

  perform set_config('my_planner.system_op', 'off', true);
  return v_ws;
end;
$$;

-- Exclusão lógica (somente owner; pessoal não pode ser excluído).
create or replace function public.delete_workspace(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.workspace_type;
begin
  if private.workspace_role(p_workspace_id) is distinct from 'owner' then
    raise exception 'Apenas o proprietário pode excluir o workspace' using errcode = '42501';
  end if;
  select type into v_type from public.workspaces where id = p_workspace_id;
  if v_type = 'personal' then
    raise exception 'O workspace pessoal não pode ser excluído' using errcode = '42501';
  end if;

  perform set_config('my_planner.system_op', 'on', true);
  update public.workspaces set deleted_at = now() where id = p_workspace_id;
  update public.planner_settings set active_workspace_id = null where active_workspace_id = p_workspace_id;
  perform set_config('my_planner.system_op', 'off', true);
end;
$$;

-- Transferência de propriedade (owner atual → membro existente).
create or replace function public.transfer_workspace_ownership(
  p_workspace_id uuid,
  p_new_owner_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type public.workspace_type;
begin
  if private.workspace_role(p_workspace_id) is distinct from 'owner' then
    raise exception 'Apenas o proprietário pode transferir' using errcode = '42501';
  end if;
  select type into v_type from public.workspaces where id = p_workspace_id;
  if v_type = 'personal' then
    raise exception 'O workspace pessoal não pode ser transferido' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.workspace_members
    where workspace_id = p_workspace_id and user_id = p_new_owner_id and user_id <> auth.uid()
  ) then
    raise exception 'O novo proprietário precisa ser membro' using errcode = '22023';
  end if;

  perform set_config('my_planner.system_op', 'on', true);
  update public.workspace_members set role = 'admin'
    where workspace_id = p_workspace_id and user_id = auth.uid();
  update public.workspace_members set role = 'owner'
    where workspace_id = p_workspace_id and user_id = p_new_owner_id;
  update public.workspaces set owner_id = p_new_owner_id where id = p_workspace_id;
  perform set_config('my_planner.system_op', 'off', true);
end;
$$;

-- Cria convite. Retorna o token em texto puro UMA única vez.
create or replace function public.create_workspace_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role public.workspace_role
)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_role public.workspace_role;
  v_type public.workspace_type;
  v_token text;
  v_id uuid;
  v_expires timestamptz;
  v_email text := lower(btrim(p_email));
begin
  v_actor_role := private.workspace_role(p_workspace_id);
  if v_actor_role is null or private.role_rank(v_actor_role) < private.role_rank('admin') then
    raise exception 'Apenas proprietário ou administrador podem convidar' using errcode = '42501';
  end if;
  if p_role = 'owner' or private.role_rank(p_role) > private.role_rank(v_actor_role) then
    raise exception 'Não é possível conceder papel superior ao seu' using errcode = '42501';
  end if;
  select w.type into v_type from public.workspaces w where w.id = p_workspace_id;
  if v_type = 'personal' then
    raise exception 'O workspace pessoal não aceita membros' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.workspace_members m
    join public.profiles p on p.id = m.user_id
    where m.workspace_id = p_workspace_id and lower(p.email) = v_email
  ) then
    raise exception 'Esta pessoa já é membro' using errcode = '23505';
  end if;

  -- Revoga convites pendentes anteriores para o mesmo e-mail.
  update public.workspace_invitations i
     set revoked_at = now()
   where i.workspace_id = p_workspace_id
     and lower(i.email) = v_email
     and i.accepted_at is null
     and i.revoked_at is null;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.workspace_invitations (workspace_id, email, role, token_hash, invited_by)
  values (
    p_workspace_id,
    v_email,
    p_role,
    encode(sha256(convert_to(v_token, 'UTF8')), 'hex'),
    auth.uid()
  )
  returning id, workspace_invitations.expires_at into v_id, v_expires;

  return query select v_id, v_token, v_expires;
end;
$$;

-- Prévia de convite para a página de aceite (dados mínimos).
create or replace function public.get_invitation_preview(p_token text)
returns table (
  workspace_name text,
  role public.workspace_role,
  email text,
  expires_at timestamptz,
  status text
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    w.name,
    i.role,
    i.email,
    i.expires_at,
    case
      when i.revoked_at is not null then 'revoked'
      when i.accepted_at is not null then 'accepted'
      when i.expires_at < now() then 'expired'
      else 'pending'
    end
  from public.workspace_invitations i
  join public.workspaces w on w.id = i.workspace_id and w.deleted_at is null
  where auth.uid() is not null
    and i.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
$$;

-- Aceita convite: o e-mail autenticado deve ser o e-mail convidado.
create or replace function public.accept_workspace_invitation(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.workspace_invitations;
  v_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then
    raise exception 'Não autenticado' using errcode = '28000';
  end if;

  select * into v_inv
  from public.workspace_invitations
  where token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
  for update;

  if not found then
    raise exception 'Convite inválido' using errcode = 'P0002';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'Convite revogado' using errcode = '22023';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'Convite já utilizado' using errcode = '22023';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'Convite expirado' using errcode = '22023';
  end if;
  if lower(v_inv.email) <> v_email then
    raise exception 'Este convite foi enviado para outro e-mail' using errcode = '42501';
  end if;
  if not exists (select 1 from public.workspaces where id = v_inv.workspace_id and deleted_at is null) then
    raise exception 'Workspace indisponível' using errcode = 'P0002';
  end if;

  perform set_config('my_planner.system_op', 'on', true);
  insert into public.workspace_members (workspace_id, user_id, role, invited_by)
  values (v_inv.workspace_id, auth.uid(), v_inv.role, v_inv.invited_by)
  on conflict (workspace_id, user_id) do nothing;

  update public.workspace_invitations
     set accepted_at = now(), accepted_by = auth.uid()
   where id = v_inv.id;
  perform set_config('my_planner.system_op', 'off', true);

  return v_inv.workspace_id;
end;
$$;

create or replace function public.revoke_workspace_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  select workspace_id into v_ws from public.workspace_invitations where id = p_invitation_id;
  if v_ws is null or not private.has_workspace_role(v_ws, 'admin') then
    raise exception 'Permissão insuficiente' using errcode = '42501';
  end if;
  update public.workspace_invitations
     set revoked_at = now()
   where id = p_invitation_id and accepted_at is null and revoked_at is null;
end;
$$;

revoke all on function public.create_workspace(text, public.workspace_type, text, text, text) from public, anon;
revoke all on function public.delete_workspace(uuid) from public, anon;
revoke all on function public.transfer_workspace_ownership(uuid, uuid) from public, anon;
revoke all on function public.create_workspace_invitation(uuid, text, public.workspace_role) from public, anon;
revoke all on function public.get_invitation_preview(text) from public, anon;
revoke all on function public.accept_workspace_invitation(text) from public, anon;
revoke all on function public.revoke_workspace_invitation(uuid) from public, anon;

grant execute on function public.create_workspace(text, public.workspace_type, text, text, text) to authenticated;
grant execute on function public.delete_workspace(uuid) to authenticated;
grant execute on function public.transfer_workspace_ownership(uuid, uuid) to authenticated;
grant execute on function public.create_workspace_invitation(uuid, text, public.workspace_role) to authenticated;
grant execute on function public.get_invitation_preview(text) to authenticated;
grant execute on function public.accept_workspace_invitation(text) to authenticated;
grant execute on function public.revoke_workspace_invitation(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.planner_settings enable row level security;

-- Privilégios de tabela: começa do zero e concede apenas o necessário.
-- anon não acessa nada.
revoke all on public.profiles, public.workspaces, public.workspace_members,
  public.workspace_invitations, public.planner_settings from anon, authenticated;

grant select, update on public.profiles to authenticated;
grant select, update on public.workspaces to authenticated;
grant select, update, delete on public.workspace_members to authenticated;
grant select on public.workspace_invitations to authenticated;
grant select, insert, update on public.planner_settings to authenticated;

-- profiles
create policy profiles_select on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or private.shares_workspace_with(id));

create policy profiles_update on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- workspaces
create policy workspaces_select on public.workspaces
  for select to authenticated
  using (deleted_at is null and private.is_workspace_member(id));

create policy workspaces_update on public.workspaces
  for update to authenticated
  using (private.has_workspace_role(id, 'admin'))
  with check (private.has_workspace_role(id, 'admin'));

-- workspace_members
create policy members_select on public.workspace_members
  for select to authenticated
  using (private.is_workspace_member(workspace_id));

create policy members_update on public.workspace_members
  for update to authenticated
  using (private.has_workspace_role(workspace_id, 'admin'))
  with check (private.has_workspace_role(workspace_id, 'admin'));

create policy members_delete on public.workspace_members
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_workspace_role(workspace_id, 'admin')
  );

-- workspace_invitations (escrita apenas via RPC)
create policy invitations_select on public.workspace_invitations
  for select to authenticated
  using (private.has_workspace_role(workspace_id, 'admin'));

-- planner_settings
create policy settings_select on public.planner_settings
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy settings_insert on public.planner_settings
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (active_workspace_id is null or private.is_workspace_member(active_workspace_id))
  );

create policy settings_update on public.planner_settings
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (active_workspace_id is null or private.is_workspace_member(active_workspace_id))
  );

-- Colunas que o cliente pode alterar (defesa em profundidade).
revoke update on public.profiles from authenticated;
grant update (full_name, avatar_url, timezone, locale) on public.profiles to authenticated;

revoke update on public.workspaces from authenticated;
grant update (name, description, type, color, icon) on public.workspaces to authenticated;

revoke update on public.workspace_members from authenticated;
grant update (role) on public.workspace_members to authenticated;
