-- Pruebas del presupuesto general de cada persona. Se corren con: npx supabase test db
begin;
select plan(6);

insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('a0000000-0000-4000-8000-0000000000b1', 'ana@pre.test',  '{"name":"Ana"}',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000b2', 'beto@pre.test', '{"name":"Beto"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.entrar(uuid) to public;

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000b1');
select lives_ok('select public.set_personal_budget(900000)', 'guarda el presupuesto general');
select lives_ok('select public.set_personal_budget(1200000)', 'guardarlo de nuevo lo reemplaza');
select is((select array_agg(amount) from public.personal_budgets where group_id is null), array[1200000::bigint], 'queda uno solo, con el último valor');

select pg_temp.entrar('b0000000-0000-4000-8000-0000000000b2');
select is((select count(*)::int from public.personal_budgets), 0, 'nadie más ve el presupuesto de otra persona');
select throws_ok('select public.set_personal_budget(-5)', 'El presupuesto no puede ser negativo', 'no acepta montos negativos');

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000b1');
select public.set_personal_budget(0);
select is((select count(*)::int from public.personal_budgets), 0, 'con 0 se borra');

select * from finish();
rollback;
