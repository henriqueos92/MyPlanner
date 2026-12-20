-- Projetos Supabase novos não concedem mais privilégios automáticos em tabelas do
-- schema public ao service_role. As Edge Functions (invite-member, delete-account,
-- ics-connect, outlook-*) usam o service_role e falhavam com "permission denied"
-- no projeto hospedado, embora funcionassem no banco local (que ainda concede).
--
-- O service_role só existe no servidor (nunca chega ao navegador) e já ignora RLS;
-- estes grants apenas restauram o acesso que as funções precisam. anon/authenticated
-- não mudam: continuam com os grants mínimos definidos em cada migration.

grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Tabelas criadas no futuro por migrations (dono: postgres) já nascem acessíveis.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to service_role;
