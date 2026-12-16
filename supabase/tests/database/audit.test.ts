import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TestDb } from './harness.ts'

/**
 * Auditoria automática do schema: falha se uma migration futura esquecer RLS,
 * expuser tabelas ao anon ou criar função SECURITY DEFINER sem search_path fixo.
 */
let db: TestDb
beforeAll(async () => {
  db = await TestDb.create()
  await db.asSystem()
})
afterAll(async () => db.close())

describe('auditoria de segurança do banco', () => {
  it('toda tabela do schema public tem RLS habilitado', async () => {
    const rows = await db.query<{ relname: string }>(
      `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`,
    )
    expect(rows.map((r) => r.relname)).toEqual([])
  })

  it('anon não tem nenhum privilégio em tabelas do schema public', async () => {
    const rows = await db.query<{ table_name: string; privilege_type: string }>(
      `select table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee = 'anon'`,
    )
    expect(rows).toEqual([])
  })

  it('authenticated nunca tem DELETE físico nem TRUNCATE em tabelas de conteúdo', async () => {
    const rows = await db.query<{ table_name: string; privilege_type: string }>(
      `select table_name, privilege_type from information_schema.role_table_grants
       where table_schema = 'public' and grantee = 'authenticated' and privilege_type in ('DELETE', 'TRUNCATE')`,
    )
    // Única exceção: sair do workspace / remover membro (regras no trigger guard_member_change).
    expect(rows).toEqual([{ table_name: 'workspace_members', privilege_type: 'DELETE' }])
  })

  it('tabelas do schema private não são acessíveis por anon/authenticated', async () => {
    const rows = await db.query<{ table_name: string; grantee: string }>(
      `select table_name, grantee from information_schema.role_table_grants
       where table_schema = 'private' and grantee in ('anon', 'authenticated')`,
    )
    expect(rows).toEqual([])
  })

  it('toda função SECURITY DEFINER tem search_path fixo', async () => {
    const rows = await db.query<{ fn: string }>(
      `select n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where p.prosecdef and n.nspname in ('public', 'private')
         and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`,
    )
    expect(rows.map((r) => r.fn)).toEqual([])
  })

  it('anon não executa nenhuma função do schema public', async () => {
    const rows = await db.query<{ fn: string }>(
      `select p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')`,
    )
    expect(rows.map((r) => r.fn)).toEqual([])
  })

  it('RPCs do backend Microsoft só executam como service_role', async () => {
    const rows = await db.query<{ fn: string }>(
      `select p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname like 'ms\\_%' and has_function_privilege('authenticated', p.oid, 'execute')`,
    )
    expect(rows).toEqual([])
  })

  it('todas as tabelas de conteúdo sincronizável têm version, updated_at e deleted_at', async () => {
    const tables = ['planner_categories', 'planner_events', 'planner_tasks', 'reminders', 'notebooks', 'notebook_pages', 'notebook_strokes', 'notebook_items']
    for (const t of tables) {
      const cols = (await db.query<{ column_name: string }>(`select column_name from information_schema.columns where table_schema = 'public' and table_name = $1`, [t])).map((c) => c.column_name)
      expect(cols, t).toEqual(expect.arrayContaining(['version', 'updated_at', 'deleted_at', 'created_by', 'updated_by', 'workspace_id']))
    }
  })
})
