-- Miru · eliminar una cuenta (grupo) completa.
-- Solo quien la creó puede eliminarla. Se borran sus gastos, pagos, integrantes, tipos de gasto,
-- invitaciones y presupuestos. No se puede deshacer.

create function public.delete_group(target_group uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  creador uuid;
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  select created_by into creador from public.groups where id = target_group;
  if not found then raise exception 'La cuenta no existe'; end if;
  if creador <> auth.uid() then raise exception 'Solo quien creó la cuenta puede eliminarla'; end if;

  -- Gastos y pagos apuntan a los integrantes sin cascada: se borran antes que el grupo.
  delete from public.payments where group_id = target_group;
  delete from public.expenses where group_id = target_group;
  delete from public.groups where id = target_group;
end $$;

revoke execute on function public.delete_group(uuid) from public, anon;
grant execute on function public.delete_group(uuid) to authenticated;
