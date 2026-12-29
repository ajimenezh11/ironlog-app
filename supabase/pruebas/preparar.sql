-- Imita en un PostgreSQL normal lo que Supabase ya trae hecho: los papeles, auth.users y auth.uid().
-- Solo para las pruebas y para «npm start». No se ejecuta en Supabase.
create role anon nologin;
create role authenticated nologin;
create schema auth;
grant usage on schema auth, public to anon, authenticated;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb not null default '{}',
  created_at         timestamptz not null default now()
);
-- Sesiones abiertas y enlaces de los correos, en versión mínima
create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users (id) on delete cascade, refresh_token text not null);
create table auth.links (token text primary key, user_id uuid not null references auth.users (id) on delete cascade, type text not null, created_at timestamptz not null default now());

create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
grant execute on function auth.uid() to anon, authenticated;

-- Los proyectos antiguos de Supabase daban permisos a todo lo nuevo: el esquema tiene que quitarlos
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
