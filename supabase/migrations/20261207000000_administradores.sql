-- Administradores de Miru: pueden crear cuentas para otras personas.
--
-- El rol vive en una tabla aparte y no en profiles, porque cada persona puede editar su propio
-- perfil: con una columna is_admin ahí, cualquiera podría darse permisos a sí misma.
-- Desde la app nadie puede escribir en esta tabla. Para nombrar al primer administrador,
-- corre esto en el editor SQL de Supabase (con tu correo):
--
--   insert into public.app_admins (profile_id)
--   select id from auth.users where email = 'tu-correo@ejemplo.cl';

create table public.app_admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.app_admins enable row level security;

-- Cada persona solo puede ver si ella misma es administradora; no puede crear, cambiar ni borrar filas.
create policy "ver si soy administrador" on public.app_admins
  for select using (profile_id = auth.uid());

revoke all on public.app_admins from anon, authenticated;
grant select on public.app_admins to authenticated;

-- ¿La persona que llama es administradora? La usan la app (para mostrar la sección) y la función
-- de servidor admin-create-user (para autorizar). La decisión real siempre la toma el servidor.
create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.app_admins where profile_id = auth.uid());
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;
