-- Miru · el presupuesto es de la persona, no de una cuenta: uno solo, que se compara con su
-- parte de los gastos de todas sus cuentas. Se guarda con group_id nulo.
-- Las filas por cuenta que ya existían se quedan (no se usan); de ellas sale el valor inicial.

alter table public.personal_budgets alter column group_id drop not null;

-- Un solo presupuesto general por persona y mes (unique no sirve con NULL: los NULL no chocan).
create unique index personal_budgets_general on public.personal_budgets (profile_id, month) where group_id is null;

drop policy "presupuesto solo del dueño" on public.personal_budgets;
create policy "presupuesto solo del dueño" on public.personal_budgets
  for all
  using (profile_id = auth.uid() and (group_id is null or public.is_member(group_id)))
  with check (profile_id = auth.uid() and (group_id is null or public.is_member(group_id)));

-- Valor inicial: el presupuesto por cuenta más alto que la persona ya tenía.
insert into public.personal_budgets (profile_id, group_id, month, amount)
  select profile_id, null, 'base', max(amount)
  from public.personal_budgets
  where group_id is not null and month = 'base'
  group by profile_id;

-- Guarda el presupuesto general de quien llama (0 lo borra).
create function public.set_personal_budget(new_amount bigint) returns void
language plpgsql security invoker set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Debes iniciar sesión'; end if;
  if new_amount is null or new_amount < 0 then raise exception 'El presupuesto no puede ser negativo'; end if;
  delete from public.personal_budgets where profile_id = auth.uid() and group_id is null and month = 'base';
  if new_amount > 0 then
    insert into public.personal_budgets (profile_id, group_id, month, amount) values (auth.uid(), null, 'base', new_amount);
  end if;
end $$;

revoke execute on function public.set_personal_budget(bigint) from public, anon;
grant execute on function public.set_personal_budget(bigint) to authenticated;
