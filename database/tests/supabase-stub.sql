-- Minimal stand-in for the parts of Supabase that schema.sql depends on.
-- Lets the schema and its row-level security be smoke-tested on plain Postgres 15+.
-- This is not Supabase: it checks SQL and policy logic only.

create role anon nologin;
create role authenticated nologin;
create role schema_owner nologin;

create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid
  language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create extension if not exists "uuid-ossp";
create publication supabase_realtime;
alter publication supabase_realtime owner to schema_owner;

grant usage on schema auth to anon, authenticated, schema_owner;
grant references, select on auth.users to schema_owner;
grant execute on function auth.uid() to anon, authenticated, schema_owner;
grant usage, create on schema public to schema_owner;
grant usage on schema public to anon, authenticated;

-- Supabase grants table access to the API roles by default; RLS decides rows.
alter default privileges for role schema_owner in schema public
  grant select, insert, update, delete on tables to anon, authenticated;
-- It also grants execute on new functions, so revoking from public is not enough.
alter default privileges for role schema_owner in schema public
  grant execute on functions to anon, authenticated;
