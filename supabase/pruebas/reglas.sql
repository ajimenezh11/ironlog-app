-- Pruebas de las reglas de acceso, con dos cuentas: Ana y Blas. Se paran en el primer fallo.
-- Se ejecutan con «npm test», después de preparar.sql y ../esquema.sql.
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@ejemplo.com'),
  ('00000000-0000-0000-0000-00000000000b', 'blas@ejemplo.com');

-- Intenta algo que tiene que fallar por permisos o por una regla; si funciona, es un agujero de seguridad
create function public.must_fail(what text, command text) returns void language plpgsql as $$
begin
  begin
    execute command;
  exception when insufficient_privilege or check_violation then return;
  end;
  raise exception 'NO ha fallado: %', what;
end $$;
grant execute on function public.must_fail(text, text) to anon, authenticated;
create function public.act_as(who text) returns void language sql as $$
  select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-00000000000' || who || '"}', true)
$$;
grant execute on function public.act_as(text) to anon, authenticated;

-- ---------- Ana ----------
begin;
set local role authenticated;
select public.act_as('a');
insert into public.records (list, id, data) values ('weights', '1', '{"kg":60}'), ('routines', 'r1', '{"name":"Pierna"}');
do $$ begin assert (select count(*) from public.records) = 2, 'Ana ve sus dos registros'; end $$;
select public.must_fail('Ana crea algo a nombre de Blas', $q$insert into public.records (user_id, list, id, data) values ('00000000-0000-0000-0000-00000000000b', 'weights', '9', '{}')$q$);
select public.must_fail('Ana le pasa un registro a Blas', $q$update public.records set user_id = '00000000-0000-0000-0000-00000000000b'$q$);
select public.must_fail('una lista que no existe', $q$insert into public.records (list, id, data) values ('otra', '1', '{}')$q$);
select public.must_fail('un registro que no es un objeto', $q$insert into public.records (list, id, data) values ('meals', '1', '[1]')$q$);
select public.must_fail('un registro enorme', $q$insert into public.records (list, id, data) values ('meals', '1', jsonb_build_object('a', repeat('x', 60000)))$q$);
select public.must_fail('Ana lee la tabla de cuentas', 'select * from auth.users');
commit;

-- ---------- Blas ----------
begin;
set local role authenticated;
select public.act_as('b');
do $$ declare n int; begin
  assert (select count(*) from public.records) = 0, 'Blas no ve nada de Ana';
  update public.records set data = '{"kg":0}'; get diagnostics n = row_count; assert n = 0, 'Blas no cambia nada de Ana';
  delete from public.records; get diagnostics n = row_count; assert n = 0, 'Blas no borra nada de Ana';
end $$;
insert into public.records (list, id, data) values ('weights', '1', '{"kg":80}'); -- mismo id que Ana: no chocan
insert into public.records (list, id, data) values ('weights', '1', '{"kg":81}') on conflict (user_id, list, id) do update set data = excluded.data;
do $$ begin assert (select data ->> 'kg' from public.records) = '81', 'Blas cambia lo suyo'; end $$;
commit;

-- ---------- Sin iniciar sesión ----------
begin;
set local role anon;
select public.must_fail('leer sin cuenta', 'select * from public.records');
select public.must_fail('escribir sin cuenta', $q$insert into public.records (list, id, data) values ('meals', '1', '{}')$q$);
select public.must_fail('borrar una cuenta sin entrar', 'select public.delete_account()');
commit;

-- ---------- Límite de registros ----------
begin;
alter table public.records disable trigger records_check;
insert into public.records (user_id, list, id, data) select '00000000-0000-0000-0000-00000000000b', 'meals', n::text, '{}' from generate_series(1, 19999) n;
alter table public.records enable trigger records_check;
set local role authenticated;
select public.act_as('b');
select public.must_fail('pasar de 20.000 registros', $q$insert into public.records (list, id, data) values ('meals', 'uno-mas', '{}')$q$);
rollback;

-- ---------- Borrar la cuenta ----------
begin;
set local role authenticated;
select public.act_as('a');
select public.delete_account();
commit;
do $$ begin
  assert (select count(*) from auth.users) = 1, 'solo queda la cuenta de Blas';
  assert not exists (select 1 from public.records where user_id = '00000000-0000-0000-0000-00000000000a'), 'con la cuenta de Ana se borran sus datos';
  assert (select count(*) from public.records) = 1, 'los datos de Blas siguen';
end $$;
