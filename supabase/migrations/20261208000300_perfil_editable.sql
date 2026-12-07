-- Miru · perfil editable: un personaje como imagen, y el correo siempre igual al de la cuenta.
--  · profiles.avatar guarda la clave de un personaje (gato, zorro…); null = la inicial del nombre.
--  · El correo se cambia con Supabase Auth (que lo confirma por correo). Cuando el cambio queda
--    confirmado, un trigger lo copia a profiles. Nadie puede escribir su correo directo en profiles:
--    si pudiera, aparecería con un correo ajeno en la búsqueda de personas.

alter table public.profiles add column avatar text check (avatar is null or avatar ~ '^[a-z]{2,20}$');

revoke update on public.profiles from authenticated;
grant update (name, color, avatar) on public.profiles to authenticated;

create function public.sync_profile_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set email = coalesce(new.email, '') where id = new.id;
  return new;
end $$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (new.email is distinct from old.email)
  execute function public.sync_profile_email();
