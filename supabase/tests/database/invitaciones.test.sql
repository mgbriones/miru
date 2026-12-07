-- Pruebas de las invitaciones dentro de la app. Se corren con: npx supabase test db
begin;
select plan(24);

-- Ana tiene un grupo. Beto y Cami tienen cuenta pero no están en él. Dani es de otro grupo.
insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('a0000000-0000-4000-8000-0000000000a1', 'ana@inv.test',  '{"name":"Ana"}',  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('b0000000-0000-4000-8000-0000000000b2', 'Beto@Inv.test', '{"name":"Beto"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c0000000-0000-4000-8000-0000000000c3', 'cami@inv.test', '{"name":"Cami"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('d0000000-0000-4000-8000-0000000000d4', 'dani@inv.test', '{"name":"Dani"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.entrar(uuid) to public;
create temp table ctx (k text primary key, v text);
grant all on ctx to public;

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000a1');
insert into ctx values ('grupo', public.create_group('Depto'));
select pg_temp.entrar('d0000000-0000-4000-8000-0000000000d4');
insert into ctx values ('grupo_dani', public.create_group('Otro'));

-- ===== Buscar =====
select pg_temp.entrar('a0000000-0000-4000-8000-0000000000a1');
select is((select name from public.find_user_by_email((select v::uuid from ctx where k = 'grupo'), '  beto@INV.test ')), 'Beto',
  'busca por correo exacto, sin importar mayúsculas ni espacios');
select is((select count(*)::int from public.find_user_by_email((select v::uuid from ctx where k = 'grupo'), 'bet')), 0,
  'un pedazo del correo no encuentra a nadie');
select is((select count(*)::int from public.find_user_by_email((select v::uuid from ctx where k = 'grupo'), 'nadie@inv.test')), 0,
  'un correo sin cuenta no devuelve nada');
select is((select is_member from public.find_user_by_email((select v::uuid from ctx where k = 'grupo'), 'ana@inv.test')), true,
  'la búsqueda dice si la persona ya está en el grupo');

select pg_temp.entrar('b0000000-0000-4000-8000-0000000000b2');
select throws_ok(format($$select * from public.find_user_by_email(%L, 'ana@inv.test')$$, (select v from ctx where k = 'grupo')),
  'No participas en ese grupo', 'quien no está en el grupo no puede buscar desde él');

-- ===== Invitar =====
select pg_temp.entrar('a0000000-0000-4000-8000-0000000000a1');
insert into ctx values ('inv_beto', public.invite_to_group((select v::uuid from ctx where k = 'grupo'), 'b0000000-0000-4000-8000-0000000000b2'));
select is(public.invite_to_group((select v::uuid from ctx where k = 'grupo'), 'b0000000-0000-4000-8000-0000000000b2')::text,
  (select v from ctx where k = 'inv_beto'), 'invitar dos veces devuelve la misma invitación pendiente');
select is((select has_pending from public.find_user_by_email((select v::uuid from ctx where k = 'grupo'), 'beto@inv.test')), true,
  'la búsqueda muestra la invitación pendiente');
select is((select invited_name from public.group_pending_invitations((select v::uuid from ctx where k = 'grupo'))), 'Beto',
  'el grupo ve a quién invitó mientras está pendiente');
select throws_ok(format($$select public.invite_to_group(%L, 'a0000000-0000-4000-8000-0000000000a1')$$, (select v from ctx where k = 'grupo')),
  'Ya estás en este grupo', 'no te puedes invitar a ti misma');
select throws_ok($$insert into public.group_invitations (group_id, invited_profile_id, invited_by)
  select v::uuid, 'c0000000-0000-4000-8000-0000000000c3', 'a0000000-0000-4000-8000-0000000000a1' from ctx where k = 'grupo'$$,
  '42501', null, 'nadie escribe invitaciones directo en la tabla');

select pg_temp.entrar('d0000000-0000-4000-8000-0000000000d4');
select throws_ok(format($$select public.invite_to_group(%L, 'c0000000-0000-4000-8000-0000000000c3')$$, (select v from ctx where k = 'grupo')),
  'No participas en ese grupo', 'no se puede invitar a un grupo ajeno');
select is((select count(*)::int from public.group_invitations), 0, 'alguien de otro grupo no ve sus invitaciones');
select throws_ok(format($$select * from public.group_pending_invitations(%L)$$, (select v from ctx where k = 'grupo')),
  'No participas en ese grupo', 'otro grupo no puede ver las invitaciones pendientes');

-- ===== La persona invitada =====
select pg_temp.entrar('b0000000-0000-4000-8000-0000000000b2');
select is((select group_name || ' · ' || invited_by_name from public.my_invitations()), 'Depto · Ana',
  'la invitada ve su invitación con el grupo y quién la invitó');
select is((select count(*)::int from public.groups), 0, 'antes de aceptar, todavía no ve el grupo');

select pg_temp.entrar('c0000000-0000-4000-8000-0000000000c3');
select is((select count(*)::int from public.my_invitations()), 0, 'otra cuenta no ve invitaciones ajenas');
select throws_ok(format($$select public.respond_invitation(%L, true)$$, (select v from ctx where k = 'inv_beto')),
  'Esa invitación no existe', 'nadie puede aceptar una invitación ajena');

select pg_temp.entrar('b0000000-0000-4000-8000-0000000000b2');
select is(public.respond_invitation((select v::uuid from ctx where k = 'inv_beto'), true)::text, (select v from ctx where k = 'grupo'),
  'aceptar devuelve el grupo');
select is((select count(*)::int from public.groups where id = (select v::uuid from ctx where k = 'grupo')), 1, 'después de aceptar, ve el grupo');
select is((select count(*)::int from public.group_members where profile_id = 'b0000000-0000-4000-8000-0000000000b2'), 1,
  'quedó como integrante una sola vez');
select throws_ok(format($$select public.respond_invitation(%L, true)$$, (select v from ctx where k = 'inv_beto')),
  'Esa invitación ya no está vigente', 'una invitación se responde una sola vez');

-- ===== Rechazar y cancelar =====
select pg_temp.entrar('a0000000-0000-4000-8000-0000000000a1');
insert into ctx values ('inv_cami', public.invite_to_group((select v::uuid from ctx where k = 'grupo'), 'c0000000-0000-4000-8000-0000000000c3'));
select lives_ok(format($$select public.cancel_invitation(%L)$$, (select v from ctx where k = 'inv_cami')), 'quien invitó puede cancelar');
select pg_temp.entrar('c0000000-0000-4000-8000-0000000000c3');
select is((select count(*)::int from public.my_invitations()), 0, 'una invitación cancelada desaparece para la invitada');

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000a1');
insert into ctx values ('inv_cami2', public.invite_to_group((select v::uuid from ctx where k = 'grupo'), 'c0000000-0000-4000-8000-0000000000c3'));
select pg_temp.entrar('c0000000-0000-4000-8000-0000000000c3');
select public.respond_invitation((select v::uuid from ctx where k = 'inv_cami2'), false);
select is((select count(*)::int from public.group_members where profile_id = 'c0000000-0000-4000-8000-0000000000c3' and group_id = (select v::uuid from ctx where k = 'grupo')), 0,
  'rechazar no la suma al grupo');

select * from finish();
rollback;
