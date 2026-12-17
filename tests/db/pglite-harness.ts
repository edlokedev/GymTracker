// Real-Postgres harness for migration tests. Applies every migration in
// order to an in-process PGlite database, with shims for the parts of
// Supabase the migrations lean on: `auth.users`, `auth.uid()` (read from a
// request setting) and the `authenticated` / `anon` roles, so RLS applies
// exactly as it does through PostgREST.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { PGlite } from '@electric-sql/pglite'

const MIGRATIONS_DIR = resolve(process.cwd(), 'supabase/migrations')

const SUPABASE_SHIMS = `
create schema auth;
create table auth.users (
  id uuid primary key,
  raw_user_meta_data jsonb
);
create function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[]
  language sql immutable
  as $$ select string_to_array(name, '/') $$;
create role anon nologin;
create role authenticated nologin;
grant usage on schema public, auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
`

// PGlite ships no pgcrypto; the only thing the schema needs from it,
// gen_random_uuid(), is built into Postgres 13+.
function stripUnavailableExtensions(sql: string): string {
  return sql.replace(/create extension if not exists "pgcrypto";/gi, '')
}

export async function createMigratedDb(): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(SUPABASE_SHIMS)
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith('.sql'))
    .sort()
  for (const file of files) {
    await db.exec(stripUnavailableExtensions(readFileSync(resolve(MIGRATIONS_DIR, file), 'utf8')))
  }
  return db
}

export async function createUser(db: PGlite, id: string): Promise<void> {
  await db.query('insert into auth.users (id) values ($1)', [id])
}

// Run `fn` as an authenticated end user (RLS applies). The role and JWT
// subject are restored afterwards, even if `fn` throws.
export async function asUser<T>(db: PGlite, userId: string, fn: () => Promise<T>): Promise<T> {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${userId}', false)`)
  try {
    return await fn()
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false)`)
  }
}

// SQLSTATE of the error thrown by `fn`, or null when it succeeds.
export async function sqlState(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn()
    return null
  } catch (err) {
    return (err as { code?: string }).code ?? 'unknown'
  }
}
