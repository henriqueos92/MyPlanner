-- =============================================================================
-- My Planner — Calendários por link publicado (.ics), somente leitura.
-- Alternativa simples à integração oficial da Microsoft: o usuário publica o
-- calendário no Outlook (ou Google/iCloud) e cola o link. O link dá acesso à
-- agenda, então é guardado CIFRADO no schema privado e nunca volta ao navegador.
-- Os eventos entram nas mesmas tabelas da integração (external_events).
-- =============================================================================
alter table public.connected_accounts drop constraint connected_accounts_provider_check;
alter table public.connected_accounts
  add constraint connected_accounts_provider_check check (provider in ('microsoft', 'ics'));

create table private.ics_feeds (
  connected_account_id uuid primary key references public.connected_accounts (id) on delete cascade,
  url_enc              text not null,
  etag                 text,
  last_modified        text,
  updated_at           timestamptz not null default now()
);
revoke all on private.ics_feeds from public, anon, authenticated;

create or replace function public.ics_feed_put(p_account_id uuid, p_url_enc text)
returns void language sql security definer set search_path = '' as $$
  insert into private.ics_feeds (connected_account_id, url_enc) values (p_account_id, p_url_enc)
  on conflict (connected_account_id) do update
    set url_enc = excluded.url_enc, etag = null, last_modified = null, updated_at = now();
$$;

create or replace function public.ics_feed_get(p_account_id uuid)
returns setof private.ics_feeds language sql stable security definer set search_path = '' as $$
  select * from private.ics_feeds where connected_account_id = p_account_id;
$$;

create or replace function public.ics_feed_meta_put(p_account_id uuid, p_etag text, p_last_modified text)
returns void language sql security definer set search_path = '' as $$
  update private.ics_feeds set etag = p_etag, last_modified = p_last_modified, updated_at = now()
  where connected_account_id = p_account_id;
$$;

do $$
declare
  f text;
begin
  foreach f in array array['ics_feed_put(uuid, text)', 'ics_feed_get(uuid)', 'ics_feed_meta_put(uuid, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$$;
