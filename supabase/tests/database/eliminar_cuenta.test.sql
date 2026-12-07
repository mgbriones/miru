-- Pruebas de eliminar una cuenta (grupo). Se corren con: npx supabase test db
begin;
select plan(7);

insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('a0000000-0000-4000-8000-0000000000e1', 'ana@del.test',  '{"name":"Ana"}',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000e2', 'beto@del.test', '{"name":"Beto"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.entrar(uuid) to public;
create temp table ctx (k text primary key, v text);
grant all on ctx to public;

-- Ana crea "Depto", suma a Beto y registra un gasto y un pago con él.
select pg_temp.entrar('a0000000-0000-4000-8000-0000000000e1');
insert into ctx values ('grupo', public.create_group('Depto'));
select pg_temp.entrar('b0000000-0000-4000-8000-0000000000e2');
insert into ctx values ('grupo_beto', public.create_group('Pega'));
reset role;
insert into public.group_members (group_id, profile_id, name, color)
  values ((select v::uuid from ctx where k = 'grupo'), 'b0000000-0000-4000-8000-0000000000e2', 'Beto', '#000');
insert into ctx select 'ana', id::text from public.group_members where profile_id = 'a0000000-0000-4000-8000-0000000000e1';
insert into ctx select 'beto', id::text from public.group_members
  where profile_id = 'b0000000-0000-4000-8000-0000000000e2' and group_id = (select v::uuid from ctx where k = 'grupo');
insert into public.expenses (id, group_id, date, amount, payer_id)
  values ('e0000000-0000-4000-8000-0000000000e9', (select v::uuid from ctx where k = 'grupo'), '2026-12-01', 1000, (select v::uuid from ctx where k = 'ana'));
insert into public.expense_shares values
  ('e0000000-0000-4000-8000-0000000000e9', (select v::uuid from ctx where k = 'ana'), 500),
  ('e0000000-0000-4000-8000-0000000000e9', (select v::uuid from ctx where k = 'beto'), 500);
insert into public.payments (group_id, date, from_id, to_id, amount)
  values ((select v::uuid from ctx where k = 'grupo'), '2026-12-02', (select v::uuid from ctx where k = 'beto'), (select v::uuid from ctx where k = 'ana'), 500);

-- ===== Quién puede =====
select pg_temp.entrar('b0000000-0000-4000-8000-0000000000e2');
select throws_ok(format('select public.delete_group(%L)', (select v from ctx where k = 'grupo')),
  'Solo quien creó la cuenta puede eliminarla', 'un integrante que no la creó no puede eliminarla');

reset role;
set local role anon;
select throws_ok(format('select public.delete_group(%L)', (select v from ctx where k = 'grupo')),
  '42501', null, 'sin sesión no se puede llamar');

-- ===== Ana la elimina =====
select pg_temp.entrar('a0000000-0000-4000-8000-0000000000e1');
select lives_ok(format('select public.delete_group(%L)', (select v from ctx where k = 'grupo')),
  'quien la creó puede eliminarla, aunque tenga gastos y pagos');
reset role;
set constraints all immediate;
select is((select count(*)::int from public.groups where id = (select v::uuid from ctx where k = 'grupo')), 0, 'la cuenta ya no existe');
select is((select count(*)::int from public.expenses where group_id = (select v::uuid from ctx where k = 'grupo'))
        + (select count(*)::int from public.payments where group_id = (select v::uuid from ctx where k = 'grupo'))
        + (select count(*)::int from public.group_members where group_id = (select v::uuid from ctx where k = 'grupo')), 0,
  'se borran sus gastos, pagos e integrantes');
select is((select count(*)::int from public.groups where id = (select v::uuid from ctx where k = 'grupo_beto')), 1, 'las otras cuentas quedan intactas');

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000e1');
select throws_ok(format('select public.delete_group(%L)', (select v from ctx where k = 'grupo')),
  'La cuenta no existe', 'una cuenta borrada no se puede volver a borrar');

select * from finish();
rollback;
