-- Miru · perfiles, grupos e invitaciones listos para el uso real
-- Qué agrega:
--  1. Un perfil se crea solo cuando alguien se registra.
--  2. create_group, accept_invite y purge_member, que hacen en el servidor, en una
--     transacción, lo que la app local hacía en el navegador.
--  3. El presupuesto personal pasa a ser uno por grupo (y "base" reemplaza al mes nulo).
--  4. Cierra huecos de las políticas: nadie puede sumar a otra cuenta a un grupo,
--     ni cambiarse como creador del grupo, ni borrar integrantes por fuera de purge_member.
--  5. Permisos explícitos: el proyecto no da acceso a la API a las tablas por defecto.

-- ---------------------------------------------------------------------------
-- 1. Perfil automático al registrarse
-- ---------------------------------------------------------------------------
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  nombre text := nullif(btrim(coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', '')), '');
begin
  insert into public.profiles (id, name, email)
  values (new.id, coalesce(nombre, split_part(new.email, '@', 1)), coalesce(new.email, ''));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Invitaciones: el código va en un enlace (#/unirse/<código>), así que sin + ni /
-- ---------------------------------------------------------------------------
alter table public.invites alter column code set default substr(replace(gen_random_uuid()::text, '-', ''), 1, 18);

-- ---------------------------------------------------------------------------
-- 3. Presupuesto personal por grupo
--    La tabla estaba vacía: se recrea. "base" vale para todos los meses y evita el
--    problema de los NULL en la restricción única (los NULL no chocan entre sí).
-- ---------------------------------------------------------------------------
drop table public.personal_budgets;

create table public.personal_budgets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  month text not null default 'base' check (month = 'base' or month ~ '^\d{4}-\d{2}$'),
  amount bigint not null check (amount > 0),
  unique (profile_id, group_id, month)
);

alter table public.personal_budgets enable row level security;

-- Solo el dueño lo lee y lo escribe, y solo mientras sea integrante del grupo.
create policy "presupuesto solo del dueño" on public.personal_budgets
  for all
  using (profile_id = auth.uid() and public.is_member(group_id))
  with check (profile_id = auth.uid() and public.is_member(group_id));

-- ---------------------------------------------------------------------------
-- 4. Políticas más estrictas
-- ---------------------------------------------------------------------------
-- Integrantes: se ven y se editan dentro del grupo. Sumar a una cuenta ajena no se puede,
-- y borrar integrantes solo se hace con purge_member (no hay permiso de DELETE).
drop policy "integrantes de mis grupos" on public.group_members;
drop policy "fundador se suma a su grupo" on public.group_members;

create policy "ver integrantes de mis grupos" on public.group_members
  for select using (public.is_member(group_id));
create policy "sumar integrantes sin cuenta o a mí" on public.group_members
  for insert with check (public.is_member(group_id) and (profile_id is null or profile_id = auth.uid()));
create policy "editar integrantes de mis grupos" on public.group_members
  for update using (public.is_member(group_id)) with check (public.is_member(group_id));

-- Invitaciones: cualquier integrante las crea y las ve, siempre a su nombre.
drop policy "invitaciones de mis grupos" on public.invites;

create policy "ver invitaciones de mis grupos" on public.invites
  for select using (public.is_member(group_id));
create policy "crear invitaciones a mi nombre" on public.invites
  for insert with check (public.is_member(group_id) and created_by = auth.uid());
create policy "quitar invitaciones de mis grupos" on public.invites
  for delete using (public.is_member(group_id));

-- Quién creó el grupo no cambia nunca: de eso depende quién puede usar purge_member.
create function public.guard_group_creator() returns trigger language plpgsql as $$
begin
  if new.created_by <> old.created_by then
    raise exception 'No se puede cambiar quién creó el grupo';
  end if;
  return new;
end $$;

create trigger groups_creator_fijo
  before update on public.groups
  for each row execute function public.guard_group_creator();

-- Una cuenta solo se vincula a un integrante sin cuenta, y solo la propia.
-- (Si auth.uid() es nulo es una acción interna, como borrar la cuenta: se deja pasar.)
create function public.guard_member_profile() returns trigger language plpgsql as $$
begin
  if auth.uid() is not null
     and new.profile_id is distinct from old.profile_id
     and not (old.profile_id is null and new.profile_id = auth.uid()) then
    raise exception 'No se puede cambiar la cuenta de un integrante';
  end if;
  return new;
end $$;

create trigger group_members_cuenta_fija
  before update on public.group_members
  for each row execute function public.guard_member_profile();

-- ---------------------------------------------------------------------------
-- 5. Funciones de la app
-- ---------------------------------------------------------------------------

-- Crea el grupo, suma a quien llama como integrante y copia los 8 tipos de gasto.
create function public.create_group(group_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  perfil public.profiles;
  gid uuid;
begin
  if uid is null then raise exception 'Debes iniciar sesión'; end if;
  if btrim(coalesce(group_name, '')) = '' then raise exception 'El grupo necesita un nombre'; end if;
  select * into perfil from public.profiles where id = uid;
  if not found then raise exception 'Tu perfil no existe'; end if;

  insert into public.groups (name, created_by) values (btrim(group_name), uid) returning id into gid;
  insert into public.group_members (group_id, profile_id, name, color, sort)
    values (gid, uid, perfil.name, perfil.color, 0);
  insert into public.categories (group_id, name, short, icon, color, tint, sort) values
    (gid, 'Supermercado',     'Súper',      'super',      '#2f6fed', '#e6eefd', 0),
    (gid, 'Arriendo',         'Arriendo',   'arriendo',   '#7a4ce0', '#efe9fc', 1),
    (gid, 'Cuentas',          'Cuentas',    'servicios',  '#c77800', '#fdf2dd', 2),
    (gid, 'Transporte',       'Transporte', 'transporte', '#0f8fa3', '#dff3f6', 3),
    (gid, 'Salidas y comida', 'Salidas',    'salidas',    '#e2543a', '#fde9e4', 4),
    (gid, 'Hogar',            'Hogar',      'hogar',      '#8a6a3b', '#f3ece1', 5),
    (gid, 'Salud',            'Salud',      'salud',      '#d23f83', '#fbe6f0', 6),
    (gid, 'Otros',            'Otros',      'otros',      '#5e636b', '#ecebe8', 7);
  return gid;
end $$;

-- Acepta una invitación: valida el código y su vencimiento y deja a quien llama como
-- integrante. Si link_member_id es un integrante sin cuenta de ese grupo, lo vincula en
-- vez de crear uno nuevo. Devuelve el id del grupo.
create function public.accept_invite(invite_code text, link_member_id uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  perfil public.profiles;
  inv public.invites;
  existente uuid;
begin
  if uid is null then raise exception 'Debes iniciar sesión'; end if;
  select * into perfil from public.profiles where id = uid;
  if not found then raise exception 'Tu perfil no existe'; end if;

  select * into inv from public.invites where code = invite_code for update;
  if not found or inv.expires_at <= now() then
    raise exception 'La invitación no existe o ya venció';
  end if;

  -- Si ya participaba, solo se reactiva.
  select id into existente from public.group_members where group_id = inv.group_id and profile_id = uid;
  if found then
    update public.group_members set status = 'active' where id = existente;
    return inv.group_id;
  end if;

  if link_member_id is not null then
    update public.group_members set profile_id = uid
      where id = link_member_id and group_id = inv.group_id and profile_id is null;
    if not found then raise exception 'Ese integrante no existe o ya tiene cuenta'; end if;
  else
    insert into public.group_members (group_id, profile_id, name, color, sort)
      select inv.group_id, uid, perfil.name, perfil.color, coalesce(max(sort), -1) + 1
      from public.group_members where group_id = inv.group_id;
  end if;

  update public.invites set uses = uses + 1 where id = inv.id;
  return inv.group_id;
end $$;

-- Elimina a un integrante para siempre. Es purgeMember de src/core/members.ts, en el servidor:
--  · borra los gastos que pagó y los pagos donde participa;
--  · lo saca de los demás gastos, que pasan a dividirse en partes iguales entre quienes quedan
--    (el resto del redondeo lo absorbe quien pagó, o si no participa, el primero del grupo);
--  · borra los gastos que quedan sin nadie.
-- Solo puede hacerlo quien creó el grupo o el propio integrante.
create function public.purge_member(target_member_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  creador uuid;
  cuenta uuid;
  e record;
  resto uuid[];
  n int;
  base bigint;
  sobra bigint;
  absorbe uuid;
begin
  select g.created_by, gm.profile_id into creador, cuenta
  from public.group_members gm join public.groups g on g.id = gm.group_id
  where gm.id = target_member_id;
  if not found then raise exception 'El integrante no existe'; end if;
  if uid is null or (uid <> creador and uid is distinct from cuenta) then
    raise exception 'Solo quien creó el grupo o el propio integrante puede eliminarlo';
  end if;

  -- La suma de las partes se revisa al final: mientras se rehacen las partes puede ser
  -- transitoriamente distinta, aunque quien llamó haya pedido revisarla al instante.
  set constraints public.expense_shares_sum deferred;

  delete from public.payments where from_id = target_member_id or to_id = target_member_id;
  delete from public.expenses where payer_id = target_member_id;

  for e in
    select ex.id, ex.amount, ex.payer_id
    from public.expenses ex join public.expense_shares s on s.expense_id = ex.id
    where s.member_id = target_member_id
  loop
    select array_agg(s.member_id order by gm.sort, gm.id) into resto
    from public.expense_shares s join public.group_members gm on gm.id = s.member_id
    where s.expense_id = e.id and s.member_id <> target_member_id;

    delete from public.expense_shares where expense_id = e.id;

    if resto is null then
      delete from public.expenses where id = e.id;
    else
      n := array_length(resto, 1);
      base := e.amount / n;
      sobra := e.amount - base * n;
      absorbe := case when e.payer_id = any (resto) then e.payer_id else resto[1] end;
      update public.expenses set mode = 'equal', updated_at = now() where id = e.id;
      insert into public.expense_shares (expense_id, member_id, amount)
        select e.id, m, base + case when m = absorbe then sobra else 0 end
        from unnest(resto) as m
        where base + case when m = absorbe then sobra else 0 end > 0;
    end if;
  end loop;

  delete from public.group_members where id = target_member_id;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Permisos
--    El proyecto no expone las tablas a la API por defecto: se da lo justo a quien inició
--    sesión (rol authenticated). El rol anon no recibe nada.
-- ---------------------------------------------------------------------------
-- Se parte de cero: la base local (y a veces un proyecto con los permisos automáticos) otorga
-- todo por defecto, y después de esto solo debe quedar lo que se concede aquí abajo.
revoke all on all tables in schema public from anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, update on public.groups to authenticated;          -- crear grupos: create_group
grant select, insert, update on public.group_members to authenticated; -- borrar: purge_member
grant select, insert, delete on public.invites to authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.expenses to authenticated;
grant select, insert, update, delete on public.expense_shares to authenticated;
grant select, insert, update, delete on public.payments to authenticated;
grant select, insert, update, delete on public.personal_budgets to authenticated;

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_member(uuid) to authenticated;
grant execute on function public.create_group(text) to authenticated;
grant execute on function public.accept_invite(text, uuid) to authenticated;
grant execute on function public.purge_member(uuid) to authenticated;
