-- =============================================================================
-- My Planner — Migration 005: Endurecimento (revisão de segurança da Etapa 7)
-- * Limite de convites por hora (evita abuso e envio em massa de e-mails).
-- =============================================================================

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
  -- Limite anti-abuso: no máximo 30 convites por hora por pessoa.
  if (
    select count(*) from public.workspace_invitations i
    where i.invited_by = auth.uid() and i.created_at > now() - interval '1 hour'
  ) >= 30 then
    raise exception 'Muitos convites em pouco tempo. Tente novamente mais tarde.' using errcode = '54000';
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

