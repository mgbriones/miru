-- Pruebas del rol de administrador. Se corren con: npx supabase test db
begin;
select plan(8);

insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('aaaaaaaa-0000-4000-8000-0000000000a1', 'admin@miru.test', '{"name":"Admin"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-4000-8000-0000000000b2', 'normal@miru.test', '{"name":"Normal"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- El primer administrador se nombra por fuera de la app (como lo haría el dueño en el editor SQL).
insert into public.app_admins (profile_id) values ('aaaaaaaa-0000-4000-8000-0000000000a1');

create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.entrar(uuid) to public;

-- ===== Administrador =====
select pg_temp.entrar('aaaaaaaa-0000-4000-8000-0000000000a1');
select ok(public.is_admin(), 'is_admin es verdadero para un administrador');
select is((select count(*)::int from public.app_admins), 1, 'un administrador se ve a sí mismo en app_admins');
select throws_ok(
  $$insert into public.app_admins (profile_id) values ('bbbbbbbb-0000-4000-8000-0000000000b2')$$,
  '42501', null, 'ni un administrador puede nombrar a otro desde la app'
);

-- ===== Usuario normal =====
select pg_temp.entrar('bbbbbbbb-0000-4000-8000-0000000000b2');
select ok(not public.is_admin(), 'is_admin es falso para un usuario normal');
select is((select count(*)::int from public.app_admins), 0, 'un usuario normal no ve quiénes son administradores');
select throws_ok(
  $$insert into public.app_admins (profile_id) values ('bbbbbbbb-0000-4000-8000-0000000000b2')$$,
  '42501', null, 'un usuario normal no puede hacerse administrador'
);
select throws_ok(
  $$delete from public.app_admins$$,
  '42501', null, 'un usuario normal no puede borrar administradores'
);

-- ===== Sin sesión =====
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select throws_ok($$select public.is_admin()$$, '42501', null, 'sin sesión no se puede llamar a is_admin');

select * from finish();
rollback;
