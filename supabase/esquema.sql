-- =========================================================
-- IronLog · base de datos de la versión pública (Supabase, PostgreSQL)
--
-- Se ejecuta una vez en el panel de Supabase: SQL Editor → pegar todo → Run.
-- Se puede repetir sin perder datos.
--
-- Las cuentas (correo y contraseña) las guarda Supabase en auth.users.
-- Aquí solo va lo que apunta cada persona.
-- =========================================================

-- Un registro por cada cosa guardada: una rutina, un entrenamiento, una comida, un peso…
-- list es el recurso de la API de IronLog y data, el mismo objeto JSON que usa la app.
create table if not exists public.records (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  list       text        not null,
  id         text        not null,
  data       jsonb       not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, list, id),
  constraint records_list check (list in ('exercises', 'routines', 'programs', 'sessions', 'foods', 'meals', 'weights', 'nutritionGoal', 'settings', 'profile')),
  constraint records_id   check (char_length(id) between 1 and 64),
  constraint records_data check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 50000)
);

-- ---------- Quién puede ver y tocar cada fila ----------
-- Sin estas reglas, cualquiera con la clave pública de la app podría leer los datos de todos.
alter table public.records enable row level security;

drop policy if exists "Cada persona ve lo suyo" on public.records;
create policy "Cada persona ve lo suyo" on public.records
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Cada persona crea lo suyo" on public.records;
create policy "Cada persona crea lo suyo" on public.records
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "Cada persona cambia lo suyo" on public.records;
create policy "Cada persona cambia lo suyo" on public.records
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "Cada persona borra lo suyo" on public.records;
create policy "Cada persona borra lo suyo" on public.records
  for delete to authenticated using (user_id = (select auth.uid()));

-- Quien no ha iniciado sesión (anon) no puede hacer nada con la tabla
revoke all on public.records from anon, authenticated;
grant select, insert, update, delete on public.records to authenticated;

-- ---------- Límite por persona ----------
-- 20.000 registros dan para muchos años. Evita que alguien llene la base de datos a propósito.
create or replace function public.check_record() returns trigger
  language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.records r where r.user_id = new.user_id) >= 20000 then
    raise exception 'Has llegado al máximo de registros' using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke execute on function public.check_record() from public, anon, authenticated;

drop trigger if exists records_check on public.records;
create trigger records_check before insert or update on public.records
  for each row execute function public.check_record();

-- ---------- Clasificación ----------
-- Solo está quien lo pide en la app (Progreso → Rangos → Clasificación). De cada persona se guardan un apodo y
-- los puntos de sus rangos: ni el correo, ni lo que levanta, ni lo que pesa.
create table if not exists public.ranking (
  user_id     uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  alias       text        not null,
  global      smallint    not null,
  pecho       smallint,
  espalda     smallint,
  hombro      smallint,
  biceps      smallint,
  triceps     smallint,
  pierna      smallint,
  gemelos     smallint,
  abdominales smallint,
  joined_at   timestamptz not null default now(),
  -- De 3 a 20 letras o números. Sin arroba, para que nadie ponga su correo sin querer
  constraint ranking_alias  check (alias ~ '^[A-Za-z0-9ÁÉÍÓÚÜÑÇáéíóúüñç][A-Za-z0-9ÁÉÍÓÚÜÑÇáéíóúüñç ._-]{1,18}[A-Za-z0-9ÁÉÍÓÚÜÑÇáéíóúüñç]$'),
  constraint ranking_points check (
    global between 0 and 700 and pecho between 0 and 700 and espalda between 0 and 700 and hombro between 0 and 700 and biceps between 0 and 700
    and triceps between 0 and 700 and pierna between 0 and 700 and gemelos between 0 and 700 and abdominales between 0 and 700)
);
create unique index if not exists ranking_one_alias on public.ranking (lower(alias));

-- Cada persona solo toca su fila, y tampoco puede leer las demás: para eso está leaderboard()
alter table public.ranking enable row level security;

drop policy if exists "Cada persona ve su puesto" on public.ranking;
create policy "Cada persona ve su puesto" on public.ranking
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Cada persona se apunta" on public.ranking;
create policy "Cada persona se apunta" on public.ranking
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists "Cada persona cambia su puesto" on public.ranking;
create policy "Cada persona cambia su puesto" on public.ranking
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

drop policy if exists "Cada persona se borra" on public.ranking;
create policy "Cada persona se borra" on public.ranking
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.ranking from anon, authenticated;
grant select, insert, update, delete on public.ranking to authenticated;

-- Los 100 primeros de una lista ('global' o un músculo) y, si no está entre ellos, quien pregunta.
-- Devuelve el apodo y los puntos, nunca de quién son. people es cuánta gente hay en esa lista.
create or replace function public.leaderboard(list text default 'global')
  returns table (place bigint, alias text, points smallint, mine boolean, people bigint)
  language sql stable security definer set search_path = '' as $$
  with marks as (
    select r.user_id, r.alias, case leaderboard.list
      when 'global' then r.global when 'pecho' then r.pecho when 'espalda' then r.espalda when 'hombro' then r.hombro
      when 'biceps' then r.biceps when 'triceps' then r.triceps when 'pierna' then r.pierna
      when 'gemelos' then r.gemelos when 'abdominales' then r.abdominales end as points
    from public.ranking r
  ), sorted as (
    select rank() over (order by m.points desc) as place, m.alias, m.points, m.user_id = (select auth.uid()) as mine, count(*) over () as people
    from marks m where m.points > 0
  )
  select s.place, s.alias, s.points, s.mine, s.people from sorted s
  where s.place <= 100 or s.mine order by s.place, lower(s.alias) limit 200
$$;
revoke execute on function public.leaderboard(text) from public, anon;
grant execute on function public.leaderboard(text) to authenticated;

-- ---------- Borrar la cuenta ----------
-- Borra a quien la llama y, en cascada, todo lo que tenía guardado.
create or replace function public.delete_account() returns void
  language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke execute on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;
