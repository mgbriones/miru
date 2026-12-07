-- Pruebas de la búsqueda parcial de usuarios. Se corren con: npx supabase test db
begin;
select plan(10);

insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('a0000000-0000-4000-8000-0000000000f1', 'ana@bus.test',        '{"name":"Ana"}',           '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000f2', 'mperez@bus.test',     '{"name":"María Pérez"}',   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-0000000000f3', 'mariano@bus.test',    '{"name":"Mariano Soto"}',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000f4', 'otro_100%@bus.test',  '{"name":"Rosa"}',          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role)
  select gen_random_uuid(), 'marta' || i || '@bus.test', json_build_object('name', 'Marta ' || i), '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'
  from generate_series(1, 8) i;

create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.entrar(uuid) to public;
create temp table ctx (k text primary key, v text);
grant all on ctx to public;

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000f1');
insert into ctx values ('g', public.create_group('Depto'));
create function pg_temp.buscar(q text) returns setof text language sql as $$
  select name from public.search_users((select v::uuid from ctx where k = 'g'), q) $$;
grant execute on function pg_temp.buscar(text) to public;

select is((select count(*)::int from pg_temp.buscar('ma')), 0, 'con menos de 3 letras no busca');
select is((select array_agg(b.x order by b.x) from pg_temp.buscar('maria') as b(x)), array['María Pérez', 'Mariano Soto'], 'busca por nombre sin importar tildes, y por el comienzo del correo');
select is((select array_agg(b.x order by b.x) from pg_temp.buscar('pérez') as b(x)), array['María Pérez'], 'encuentra por el apellido');
select is((select array_agg(b.x order by b.x) from pg_temp.buscar('mper') as b(x)), array['María Pérez'], 'busca por el comienzo del correo');
select is((select count(*)::int from pg_temp.buscar('mar')), 6, 'devuelve a lo más 6 personas');
select is((select count(*)::int from pg_temp.buscar('ana@bus.test')), 0, 'no se encuentra a sí misma');
select is((select count(*)::int from pg_temp.buscar('100%')), 0, 'el % se busca como texto, no como comodín');
select is((select email from public.search_users((select v::uuid from ctx where k = 'g'), 'mariano')), 'ma•••@bus.test',
  'el correo se muestra tapado');
select is((select email from public.search_users((select v::uuid from ctx where k = 'g'), 'Mariano@bus.test')), 'mariano@bus.test',
  'con el correo completo se muestra entero');

select pg_temp.entrar('b0000000-0000-4000-8000-0000000000f2');
select throws_ok(format($$select * from public.search_users(%L, 'ana')$$, (select v from ctx where k = 'g')),
  'No participas en ese grupo', 'no se busca desde una cuenta ajena');

select * from finish();
rollback;
