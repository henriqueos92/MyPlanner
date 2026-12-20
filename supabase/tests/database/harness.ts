/**
 * Harness de testes de banco com PGlite (PostgreSQL real em WASM).
 *
 * Reproduz o mínimo do ambiente Supabase necessário para validar as
 * migrations e as policies RLS sem Docker:
 *   - papéis anon / authenticated / service_role
 *   - schema auth com auth.users, auth.uid() e auth.jwt()
 *   - privilégios padrão equivalentes aos do Supabase (grant all para os papéis da API)
 *
 * Os testes de integração contra o Supabase local (pgTAP via `supabase test db`)
 * continuam recomendados quando o Docker estiver disponível.
 */
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'

const MIGRATIONS_DIR = join(import.meta.dirname, '..', '..', 'migrations')

const SUPABASE_STUB = /* sql */ `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema auth;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;

  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    created_at timestamptz not null default now()
  );

  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;

  create function auth.uid() returns uuid language sql stable as $$
    select nullif(auth.jwt() ->> 'sub', '')::uuid
  $$;

  grant execute on function auth.jwt() to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;

  -- Storage (mínimo para as policies de arquivos).
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key, name text not null, public boolean default false,
    file_size_limit bigint, allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text not null,
    owner uuid default auth.uid(),
    created_at timestamptz default now()
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects to authenticated, service_role;
  grant select on storage.buckets to authenticated, service_role;
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  grant execute on function storage.foldername(text) to anon, authenticated, service_role;

  -- Mesmos privilégios padrão do Supabase: a segurança depende de RLS + revokes.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`

export interface TestUser {
  id: string
  email: string
}

export class TestDb {
  readonly pg: PGlite

  private constructor(pg: PGlite) {
    this.pg = pg
  }

  static async create(): Promise<TestDb> {
    const pg = new PGlite()
    await pg.exec(SUPABASE_STUB)
    const files = readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort()
    for (const file of files) {
      await pg.exec(readFileSync(join(MIGRATIONS_DIR, file), 'utf8'))
    }
    return new TestDb(pg)
  }

  /** Cria um usuário como o Supabase Auth faria (dispara os triggers). */
  async createUser(email = `${randomUUID()}@test.local`, fullName = 'Usuário Teste'): Promise<TestUser> {
    await this.asSystem()
    const res = await this.pg.query<{ id: string }>(
      `insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id`,
      [email, JSON.stringify({ full_name: fullName })],
    )
    return { id: res.rows[0].id, email }
  }

  async asSystem(): Promise<void> {
    await this.pg.exec(`reset role; select set_config('request.jwt.claims', '', false);`)
  }

  /** Backend (Edge Functions com a service role key). */
  async asService(): Promise<void> {
    await this.pg.exec(`reset role; select set_config('request.jwt.claims', '{"role":"service_role"}', false); set role service_role;`)
  }

  async asAnon(): Promise<void> {
    await this.pg.exec(`reset role; select set_config('request.jwt.claims', '{"role":"anon"}', false); set role anon;`)
  }

  async as(user: TestUser): Promise<void> {
    const claims = JSON.stringify({ sub: user.id, email: user.email, role: 'authenticated' })
    await this.pg.query(`reset role`)
    await this.pg.query(`select set_config('request.jwt.claims', $1, false)`, [claims])
    await this.pg.query(`set role authenticated`)
  }

  async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
    const res = await this.pg.query<T>(sql, params)
    return res.rows
  }

  /** Executa e retorna a mensagem de erro (ou null em caso de sucesso). */
  async error(sql: string, params: unknown[] = []): Promise<string | null> {
    try {
      await this.pg.query(sql, params)
      return null
    } catch (e) {
      return e instanceof Error ? e.message : String(e)
    }
  }

  async close(): Promise<void> {
    await this.pg.close()
  }
}
