-- Pruebas del perfil editable. Se corren con: npx supabase test db
begin;
select plan(6);

insert into auth.users (id, email, raw_user_meta_data, instance_id, aud, role) values
  ('a0000000-0000-4000-8000-0000000000c1', 'ana@per.test', '{"name":"Ana"}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

create function pg_temp.entrar(uid uuid) returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;
grant execute on function pg_temp.entrar(uuid) to public;

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000c1');
select lives_ok($$update public.profiles set avatar = 'zorro' where id = auth.uid()$$, 'puede elegir su personaje');
select is((select avatar from public.profiles where id = auth.uid()), 'zorro', 'el personaje queda guardado');
select throws_ok($$update public.profiles set avatar = '<script>' where id = auth.uid()$$, '23514', null, 'solo acepta claves de personaje');
select throws_ok($$update public.profiles set email = 'otra@per.test' where id = auth.uid()$$, '42501', null, 'no puede escribir su correo directo en el perfil');

reset role;
update auth.users set email = 'ana.nueva@per.test' where id = 'a0000000-0000-4000-8000-0000000000c1';
select is((select email from public.profiles where id = 'a0000000-0000-4000-8000-0000000000c1'), 'ana.nueva@per.test',
  'cuando cambia el correo de la cuenta, cambia en el perfil');

select pg_temp.entrar('a0000000-0000-4000-8000-0000000000c1');
select lives_ok($$update public.profiles set name = 'Ana María' where id = auth.uid()$$, 'puede cambiar su nombre');

select * from finish();
rollback;
