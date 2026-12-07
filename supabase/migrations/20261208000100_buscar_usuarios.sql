-- Miru · buscar usuarios por parte del nombre o del correo, para invitarlos a una cuenta.
-- Para no exponer a todos los usuarios: hacen falta al menos 3 letras, se devuelven a lo más 6,
-- y el correo se muestra tapado (an•••@gmail.com) salvo que se haya escrito completo.
-- find_user_by_email (correo exacto) se mantiene para versiones anteriores de la app.

create function public.search_users(target_group uuid, query text)
returns table (id uuid, name text, color text, email text, is_member boolean, has_pending boolean)
language plpgsql stable security definer set search_path = public as $$
declare
  q text := lower(btrim(coalesce(query, '')));
  pat text;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if not public.is_member(target_group) then raise exception 'No participas en ese grupo'; end if;
  if char_length(q) < 3 then return; end if;

  -- Lo escrito se busca tal cual: % y _ no son comodines. Sin tildes, para que "maria" encuentre "María".
  pat := replace(replace(replace(translate(q, 'áéíóúüñ', 'aeiouun'), '\', '\\'), '%', '\%'), '_', '\_');

  return query
    select p.id, p.name, p.color,
      case when lower(p.email) = q then p.email
           else left(split_part(p.email, '@', 1), 2) || '•••@' || split_part(p.email, '@', 2) end,
      exists (select 1 from public.group_members gm
              where gm.group_id = target_group and gm.profile_id = p.id and gm.status = 'active'),
      exists (select 1 from public.group_invitations gi
              where gi.group_id = target_group and gi.invited_profile_id = p.id and gi.status = 'pending')
    from public.profiles p
    where p.id <> auth.uid()
      and (lower(p.email) like pat || '%'
           or translate(lower(p.name), 'áéíóúüñ', 'aeiouun') like '%' || pat || '%')
    order by (lower(p.email) = q) desc,
             (translate(lower(p.name), 'áéíóúüñ', 'aeiouun') like pat || '%') desc,
             p.name
    limit 6;
end $$;

revoke execute on function public.search_users(uuid, text) from public, anon;
grant execute on function public.search_users(uuid, text) to authenticated;
