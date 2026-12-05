-- Miru · guardar un gasto y sus partes en una sola transacción
-- supabase-js no tiene transacciones del lado del cliente, y la suma de las partes se revisa
-- al final de la transacción. Con una función, el gasto y sus partes viajan juntos.
-- Corre con los permisos de quien llama (security invoker): las políticas RLS siguen mandando,
-- así que solo se puede guardar en grupos donde la persona es integrante.
--
-- expense = {
--   "id": uuid, "group_id": uuid, "date": "2026-12-04", "description": text,
--   "category_id": uuid | null, "amount": número, "payer_id": uuid, "mode": "equal" | "amounts",
--   "shares": [{ "member_id": uuid, "amount": número }, ...]
-- }
create function public.save_expense(expense jsonb) returns void
language plpgsql security invoker set search_path = public as $$
declare
  eid uuid := (expense ->> 'id')::uuid;
begin
  insert into public.expenses (id, group_id, date, description, category_id, amount, payer_id, mode, created_by)
  values (
    eid,
    (expense ->> 'group_id')::uuid,
    (expense ->> 'date')::date,
    coalesce(expense ->> 'description', ''),
    nullif(expense ->> 'category_id', '')::uuid,
    (expense ->> 'amount')::bigint,
    (expense ->> 'payer_id')::uuid,
    coalesce(expense ->> 'mode', 'equal'),
    auth.uid()
  )
  on conflict (id) do update set
    date = excluded.date,
    description = excluded.description,
    category_id = excluded.category_id,
    amount = excluded.amount,
    payer_id = excluded.payer_id,
    mode = excluded.mode,
    updated_at = now();

  delete from public.expense_shares where expense_id = eid;
  insert into public.expense_shares (expense_id, member_id, amount)
    select eid, (s ->> 'member_id')::uuid, (s ->> 'amount')::bigint
    from jsonb_array_elements(coalesce(expense -> 'shares', '[]'::jsonb)) as s;
end $$;

revoke execute on function public.save_expense(jsonb) from public, anon;
grant execute on function public.save_expense(jsonb) to authenticated;
