-- Invitaciones dentro de la app.
--
-- Para sumar a alguien a un grupo, esa persona debe tener cuenta en Miru:
--  1. un integrante la busca por su correo exacto (find_user_by_email);
--  2. le envía una invitación (invite_to_group);
--  3. a la persona le aparece la invitación en su sesión (my_invitations, y en tiempo real);
--  4. la acepta o la rechaza (respond_invitation). Solo al aceptar entra al grupo.
-- Quien invitó, u otro integrante, puede cancelarla mientras esté pendiente (cancel_invitation).

create table public.group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  invited_profile_id uuid not null references public.profiles (id) on delete cascade,
  invited_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz
);

-- Una sola invitación pendiente por persona y grupo.
create unique index group_invitations_una_pendiente
  on public.group_invitations (group_id, invited_profile_id) where status = 'pending';
create index group_invitations_invitado on public.group_invitations (invited_profile_id) where status = 'pending';

alter table public.group_invitations enable row level security;

-- Las ve la persona invitada y los integrantes del grupo. Nadie las escribe directo: solo por las funciones.
create policy "ver invitaciones propias o de mis grupos" on public.group_invitations
  for select using (invited_profile_id = auth.uid() or public.is_member(group_id));

revoke all on public.group_invitations from anon, authenticated;
grant select on public.group_invitations to authenticated;

-- ---------------------------------------------------------------------------
-- Buscar una cuenta por su correo exacto, para invitarla a un grupo donde participo.
-- Solo coincidencia exacta (no se puede listar ni adivinar correos por partes).
-- ---------------------------------------------------------------------------
create function public.find_user_by_email(target_group uuid, target_email text)
returns table (id uuid, name text, color text, is_member boolean, has_pending boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not public.is_member(target_group) then raise exception 'No participas en ese grupo'; end if;
  return query
    select p.id, p.name, p.color,
      exists (select 1 from public.group_members gm
              where gm.group_id = target_group and gm.profile_id = p.id and gm.status = 'active'),
      exists (select 1 from public.group_invitations gi
              where gi.group_id = target_group and gi.invited_profile_id = p.id and gi.status = 'pending')
    from public.profiles p
    where lower(p.email) = lower(btrim(target_email))
    limit 1;
end $$;

-- ---------------------------------------------------------------------------
-- Invitar a una cuenta a un grupo donde participo. Devuelve el id de la invitación.
-- Si ya hay una pendiente, devuelve esa (no se duplica).
-- ---------------------------------------------------------------------------
create function public.invite_to_group(target_group uuid, target_profile uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  existente uuid;
begin
  if uid is null then raise exception 'Debes iniciar sesión'; end if;
  if not public.is_member(target_group) then raise exception 'No participas en ese grupo'; end if;
  if target_profile = uid then raise exception 'Ya estás en este grupo'; end if;
  if not exists (select 1 from public.profiles where id = target_profile) then
    raise exception 'Esa cuenta no existe';
  end if;
  if exists (select 1 from public.group_members
             where group_id = target_group and profile_id = target_profile and status = 'active') then
    raise exception 'Esa persona ya está en el grupo';
  end if;

  select id into existente from public.group_invitations
    where group_id = target_group and invited_profile_id = target_profile and status = 'pending';
  if existente is not null then return existente; end if;

  insert into public.group_invitations (group_id, invited_profile_id, invited_by)
    values (target_group, target_profile, uid)
    returning id into existente;
  return existente;
end $$;

-- ---------------------------------------------------------------------------
-- Mis invitaciones pendientes, con el nombre del grupo y de quien invitó.
-- (La persona todavía no es integrante, así que no puede leer el grupo directo.)
-- ---------------------------------------------------------------------------
create function public.my_invitations()
returns table (id uuid, group_id uuid, group_name text, invited_by_name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select gi.id, gi.group_id, g.name, p.name, gi.created_at
  from public.group_invitations gi
  join public.groups g on g.id = gi.group_id
  join public.profiles p on p.id = gi.invited_by
  where gi.invited_profile_id = auth.uid() and gi.status = 'pending'
  order by gi.created_at desc;
$$;

-- ---------------------------------------------------------------------------
-- Invitaciones pendientes de un grupo donde participo, con el nombre de cada invitado
-- (todavía no es integrante, así que su perfil no se puede leer directo).
-- ---------------------------------------------------------------------------
create function public.group_pending_invitations(target_group uuid)
returns table (id uuid, invited_name text, invited_email text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_member(target_group) then raise exception 'No participas en ese grupo'; end if;
  return query
    select gi.id, p.name, p.email, gi.created_at
    from public.group_invitations gi join public.profiles p on p.id = gi.invited_profile_id
    where gi.group_id = target_group and gi.status = 'pending'
    order by gi.created_at desc;
end $$;

-- ---------------------------------------------------------------------------
-- Aceptar o rechazar una invitación propia. Al aceptar, entra al grupo (o vuelve, si estaba
-- archivada) y devuelve el id del grupo.
-- ---------------------------------------------------------------------------
create function public.respond_invitation(invitation_id uuid, accept boolean)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  inv public.group_invitations;
  perfil public.profiles;
  existente uuid;
begin
  if uid is null then raise exception 'Debes iniciar sesión'; end if;
  select * into inv from public.group_invitations where id = invitation_id for update;
  if not found or inv.invited_profile_id <> uid then raise exception 'Esa invitación no existe'; end if;
  if inv.status <> 'pending' then raise exception 'Esa invitación ya no está vigente'; end if;

  update public.group_invitations
    set status = case when accept then 'accepted' else 'declined' end, responded_at = now()
    where id = inv.id;
  if not accept then return inv.group_id; end if;

  select id into existente from public.group_members where group_id = inv.group_id and profile_id = uid;
  if existente is not null then
    update public.group_members set status = 'active' where id = existente;
  else
    select * into perfil from public.profiles where id = uid;
    insert into public.group_members (group_id, profile_id, name, color, sort)
      select inv.group_id, uid, perfil.name, perfil.color, coalesce(max(sort), -1) + 1
      from public.group_members where group_id = inv.group_id;
  end if;
  return inv.group_id;
end $$;

-- ---------------------------------------------------------------------------
-- Cancelar una invitación pendiente de un grupo donde participo.
-- ---------------------------------------------------------------------------
create function public.cancel_invitation(invitation_id uuid)
returns void
language plpgsql security definer set search_path = public as $$
declare
  inv public.group_invitations;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  select * into inv from public.group_invitations where id = invitation_id for update;
  if not found or not public.is_member(inv.group_id) then raise exception 'Esa invitación no existe'; end if;
  if inv.status <> 'pending' then raise exception 'Esa invitación ya no está vigente'; end if;
  update public.group_invitations set status = 'cancelled', responded_at = now() where id = inv.id;
end $$;

revoke execute on function public.find_user_by_email(uuid, text), public.invite_to_group(uuid, uuid),
  public.my_invitations(), public.respond_invitation(uuid, boolean), public.cancel_invitation(uuid),
  public.group_pending_invitations(uuid)
  from public, anon;
grant execute on function public.find_user_by_email(uuid, text), public.invite_to_group(uuid, uuid),
  public.my_invitations(), public.respond_invitation(uuid, boolean), public.cancel_invitation(uuid),
  public.group_pending_invitations(uuid)
  to authenticated;

-- Para que la invitación le aparezca al instante a la persona invitada.
alter publication supabase_realtime add table public.group_invitations;
