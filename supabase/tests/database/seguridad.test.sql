-- Pruebas de seguridad (RLS) y de las funciones de grupos. Se corren con: npx supabase test db
begin;
select plan(41);

-- Cuatro cuentas: Ana crea el grupo, Beto es de otro grupo, Cami se une por invitación.
insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'ana@miru.test',  '{"name":"Ana"}',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'beto@miru.test', '{"name":"Beto"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('cccccccc-0000-4000-8000-000000000003', 'cami@miru.test', '{}',              '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

select is((select count(*)::int from public.profiles), 3, 'registrarse crea el perfil');
select is((select name from public.profiles where id = 'cccccccc-0000-4000-8000-000000000003'), 'cami', 'sin nombre, el perfil usa lo que va antes de la @');

-- Se entra como cada persona cambiando el rol y el sub del token.
create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
create function pg_temp.salir() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
end $$;
grant execute on function pg_temp.entrar(uuid), pg_temp.salir() to public;

-- Guarda ids y el código de la invitación entre un usuario y otro.
create temp table ctx (k text primary key, v text);
grant all on ctx to public;

-- ===== Ana crea su grupo y carga datos =====
select pg_temp.entrar('aaaaaaaa-0000-4000-8000-000000000001');
insert into ctx values ('grupo_ana', public.create_group('Casa'));

select is((select count(*)::int from public.group_members where group_id = (select v::uuid from ctx where k = 'grupo_ana')), 1, 'create_group suma a quien lo crea');
select is((select count(*)::int from public.categories where group_id = (select v::uuid from ctx where k = 'grupo_ana')), 8, 'create_group copia los 8 tipos de gasto');
select throws_ok($$select public.create_group('   ')$$, 'El grupo necesita un nombre', 'create_group exige un nombre');

insert into ctx select 'miembro_ana', id::text from public.group_members where profile_id = 'aaaaaaaa-0000-4000-8000-000000000001';

insert into public.expenses (id, group_id, date, description, amount, payer_id)
  values ('eeeeeeee-0000-4000-8000-000000000001', (select v::uuid from ctx where k = 'grupo_ana'), '2026-12-01', 'Super', 100, (select v::uuid from ctx where k = 'miembro_ana'));
insert into public.expense_shares values ('eeeeeeee-0000-4000-8000-000000000001', (select v::uuid from ctx where k = 'miembro_ana'), 100);
insert into public.personal_budgets (profile_id, group_id, amount)
  values ('aaaaaaaa-0000-4000-8000-000000000001', (select v::uuid from ctx where k = 'grupo_ana'), 500000);
insert into public.invites (group_id, created_by)
  values ((select v::uuid from ctx where k = 'grupo_ana'), 'aaaaaaaa-0000-4000-8000-000000000001');
insert into ctx select 'codigo', code from public.invites;

select is((select length(v) from ctx where k = 'codigo'), 18, 'el código de invitación es hexadecimal, sin + ni /');
select throws_ok(
  $$insert into public.group_members (group_id, profile_id, name, color) values ((select v::uuid from ctx where k = 'grupo_ana'), 'bbbbbbbb-0000-4000-8000-000000000002', 'Beto', '#000')$$,
  '42501', null, 'no se puede sumar a una cuenta ajena al grupo');
select throws_ok(
  $$update public.groups set created_by = 'bbbbbbbb-0000-4000-8000-000000000002' where id = (select v::uuid from ctx where k = 'grupo_ana')$$,
  'No se puede cambiar quién creó el grupo', 'el creador del grupo no se cambia');
select throws_ok(
  $$delete from public.group_members where id = (select v::uuid from ctx where k = 'miembro_ana')$$,
  '42501', null, 'integrantes no se borran directo: solo con purge_member');

-- ===== Beto, de otro grupo, no ve nada de Ana =====
select pg_temp.entrar('bbbbbbbb-0000-4000-8000-000000000002');
insert into ctx values ('grupo_beto', public.create_group('Viaje'));
select is((select count(*)::int from public.groups), 1, 'Beto solo ve su grupo');
select is((select count(*)::int from public.expenses), 0, 'Beto no ve gastos de otro grupo');
select is((select count(*)::int from public.expense_shares), 0, 'Beto no ve partes de otro grupo');
select is((select count(*)::int from public.payments), 0, 'Beto no ve pagos de otro grupo');
select is((select count(*)::int from public.group_members where group_id = (select v::uuid from ctx where k = 'grupo_ana')), 0, 'Beto no ve integrantes de otro grupo');
select is((select count(*)::int from public.invites where group_id = (select v::uuid from ctx where k = 'grupo_ana')), 0, 'Beto no ve invitaciones de otro grupo');
select is((select count(*)::int from public.profiles where id = 'aaaaaaaa-0000-4000-8000-000000000001'), 0, 'Beto no ve el perfil de Ana');
select is((select count(*)::int from public.personal_budgets), 0, 'Beto no lee presupuestos ajenos');
select throws_ok(
  $$insert into public.expenses (group_id, date, amount, payer_id) values ((select v::uuid from ctx where k = 'grupo_ana'), '2026-12-02', 50, (select v::uuid from ctx where k = 'miembro_ana'))$$,
  '42501', null, 'Beto no puede escribir gastos en el grupo de Ana');
select throws_ok(
  $$select public.purge_member((select v::uuid from ctx where k = 'miembro_ana'))$$,
  'Solo quien creó el grupo o el propio integrante puede eliminarlo', 'Beto no puede eliminar integrantes de Ana');
select throws_ok($$select public.accept_invite('no-existe')$$, 'La invitación no existe o ya venció', 'código inválido');

-- ===== Sin sesión no se ve nada =====
select pg_temp.salir();
set local role anon;
select throws_ok($$select count(*) from public.expenses$$, '42501', null, 'sin sesión no se lee ninguna tabla');
select throws_ok($$select public.create_group('x')$$, '42501', null, 'sin sesión no se ejecutan las funciones');

-- ===== Cami se une por la invitación de Ana =====
select pg_temp.salir();
update public.invites set expires_at = now() - interval '1 day';
select pg_temp.entrar('cccccccc-0000-4000-8000-000000000003');
select throws_ok(
  $$select public.accept_invite((select v from ctx where k = 'codigo'))$$,
  'La invitación no existe o ya venció', 'una invitación vencida no sirve');

select pg_temp.salir();
update public.invites set expires_at = now() + interval '1 day';
select pg_temp.entrar('cccccccc-0000-4000-8000-000000000003');
select is(public.accept_invite((select v from ctx where k = 'codigo')), (select v::uuid from ctx where k = 'grupo_ana'), 'accept_invite devuelve el grupo');
select is((select count(*)::int from public.expenses), 1, 'Cami ya ve los gastos del grupo');
select is((select count(*)::int from public.personal_budgets), 0, 'Cami, ya dentro del grupo, tampoco lee el presupuesto de Ana');
select is((select count(*)::int from public.group_members where profile_id = 'cccccccc-0000-4000-8000-000000000003'), 1, 'Cami quedó como integrante');

-- ===== purge_member =====
-- Ana paga 101 entre Ana (51) y Cami (50). Cami paga 60 entre las dos. Cami le pagó 10 a Ana.
select pg_temp.entrar('cccccccc-0000-4000-8000-000000000003');
insert into ctx select 'miembro_cami', id::text from public.group_members where profile_id = 'cccccccc-0000-4000-8000-000000000003';
insert into public.expenses (id, group_id, date, amount, payer_id)
  values ('eeeeeeee-0000-4000-8000-000000000003', (select v::uuid from ctx where k = 'grupo_ana'), '2026-12-03', 60, (select v::uuid from ctx where k = 'miembro_cami'));
insert into public.expense_shares values
  ('eeeeeeee-0000-4000-8000-000000000003', (select v::uuid from ctx where k = 'miembro_cami'), 30),
  ('eeeeeeee-0000-4000-8000-000000000003', (select v::uuid from ctx where k = 'miembro_ana'), 30);
select throws_ok(
  $$select public.purge_member((select v::uuid from ctx where k = 'miembro_ana'))$$,
  'Solo quien creó el grupo o el propio integrante puede eliminarlo', 'un integrante común no elimina a otro');

select pg_temp.entrar('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.expenses (id, group_id, date, amount, payer_id)
  values ('eeeeeeee-0000-4000-8000-000000000002', (select v::uuid from ctx where k = 'grupo_ana'), '2026-12-02', 101, (select v::uuid from ctx where k = 'miembro_ana'));
insert into public.expense_shares values
  ('eeeeeeee-0000-4000-8000-000000000002', (select v::uuid from ctx where k = 'miembro_ana'), 51),
  ('eeeeeeee-0000-4000-8000-000000000002', (select v::uuid from ctx where k = 'miembro_cami'), 50);
insert into public.payments (group_id, date, from_id, to_id, amount)
  values ((select v::uuid from ctx where k = 'grupo_ana'), '2026-12-04', (select v::uuid from ctx where k = 'miembro_cami'), (select v::uuid from ctx where k = 'miembro_ana'), 10);
set constraints all immediate;

select lives_ok($$select public.purge_member((select v::uuid from ctx where k = 'miembro_cami'))$$, 'quien creó el grupo elimina a Cami');
select lives_ok($$set constraints all immediate$$, 'las partes siguen sumando el monto de cada gasto');
select is((select count(*)::int from public.expenses), 2, 'se borró el gasto que pagó Cami y quedaron los otros dos');
select is((select array_agg(amount order by amount) from public.expense_shares where expense_id = 'eeeeeeee-0000-4000-8000-000000000002'), array[101::bigint], 'el gasto compartido pasó a Ana sola, con los 101');
select is((select count(*)::int from public.payments), 0, 'se borraron los pagos de Cami');
select is((select count(*)::int from public.group_members where id = (select v::uuid from ctx where k = 'miembro_cami')), 0, 'Cami ya no es integrante');

select pg_temp.entrar('cccccccc-0000-4000-8000-000000000003');
select is((select count(*)::int from public.expenses), 0, 'Cami eliminada ya no ve los gastos');

-- Cualquiera puede irse por su cuenta: Beto elimina su propio integrante.
select pg_temp.entrar('bbbbbbbb-0000-4000-8000-000000000002');
select lives_ok(
  $$select public.purge_member((select id from public.group_members where profile_id = 'bbbbbbbb-0000-4000-8000-000000000002'))$$,
  'un integrante puede eliminarse a sí mismo');

-- ===== save_expense: gasto y partes en una sola transacción =====
select pg_temp.entrar('aaaaaaaa-0000-4000-8000-000000000001');
select lives_ok($$select public.save_expense(jsonb_build_object(
  'id', 'eeeeeeee-0000-4000-8000-000000000004', 'group_id', (select v from ctx where k = 'grupo_ana'),
  'date', '2026-12-05', 'description', 'Pan', 'category_id', null, 'amount', 90,
  'payer_id', (select v from ctx where k = 'miembro_ana'), 'mode', 'equal',
  'shares', jsonb_build_array(jsonb_build_object('member_id', (select v from ctx where k = 'miembro_ana'), 'amount', 90))))$$,
  'save_expense crea el gasto con sus partes');
select is((select sum(amount)::int from public.expense_shares where expense_id = 'eeeeeeee-0000-4000-8000-000000000004'), 90, 'las partes quedaron guardadas');
select lives_ok($$select public.save_expense(jsonb_build_object(
  'id', 'eeeeeeee-0000-4000-8000-000000000004', 'group_id', (select v from ctx where k = 'grupo_ana'),
  'date', '2026-12-05', 'description', 'Pan', 'category_id', null, 'amount', 80,
  'payer_id', (select v from ctx where k = 'miembro_ana'), 'mode', 'equal',
  'shares', jsonb_build_array(jsonb_build_object('member_id', (select v from ctx where k = 'miembro_ana'), 'amount', 80))))$$,
  'save_expense actualiza un gasto y reemplaza sus partes');
select throws_ok($$select public.save_expense(jsonb_build_object(
  'id', 'eeeeeeee-0000-4000-8000-000000000005', 'group_id', (select v from ctx where k = 'grupo_ana'),
  'date', '2026-12-05', 'description', 'Mal', 'amount', 50,
  'payer_id', (select v from ctx where k = 'miembro_ana'), 'mode', 'amounts',
  'shares', jsonb_build_array(jsonb_build_object('member_id', (select v from ctx where k = 'miembro_ana'), 'amount', 40))));
  set constraints all immediate$$,
  'Las partes suman 40 y el gasto es 50', 'save_expense no deja partes que no sumen el monto');
select pg_temp.entrar('bbbbbbbb-0000-4000-8000-000000000002');
select throws_ok($$select public.save_expense(jsonb_build_object(
  'id', 'eeeeeeee-0000-4000-8000-000000000006', 'group_id', (select v from ctx where k = 'grupo_ana'),
  'date', '2026-12-05', 'amount', 10, 'payer_id', (select v from ctx where k = 'miembro_ana'), 'mode', 'equal',
  'shares', jsonb_build_array(jsonb_build_object('member_id', (select v from ctx where k = 'miembro_ana'), 'amount', 10))))$$,
  '42501', null, 'save_expense no guarda en grupos ajenos');

select * from finish();
rollback;
