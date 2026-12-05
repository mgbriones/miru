-- Miru · esquema inicial
-- Montos en enteros (pesos chilenos). El saldo no se guarda: se calcula desde gastos, partes y pagos.
-- Row Level Security: cada persona solo ve los grupos donde es integrante,
-- y el presupuesto personal solo lo lee su dueño.

create extension if not exists pgcrypto;

-- Perfil de cada usuario de Auth
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  email text not null,
  color text not null default '#2f6fed',
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'CLP',
  theme text not null default 'grafito',
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now()
);

-- Un integrante puede existir sin cuenta (profile_id nulo) hasta que acepta la invitación.
create table public.group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  profile_id uuid references public.profiles (id) on delete set null,
  name text not null,
  color text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (group_id, profile_id)
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  code text not null unique default encode(gen_random_bytes(9), 'base64'),
  expires_at timestamptz not null default now() + interval '14 days',
  uses int not null default 0,
  created_by uuid not null references public.profiles (id)
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  name text not null,
  short text not null,
  icon text not null,
  color text not null,
  tint text not null,
  sort int not null default 0
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  date date not null,
  description text not null default '',
  category_id uuid references public.categories (id) on delete set null,
  amount bigint not null check (amount > 0),
  payer_id uuid not null references public.group_members (id),
  mode text not null default 'equal' check (mode in ('equal', 'amounts')),
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_group_date on public.expenses (group_id, date desc);

create table public.expense_shares (
  expense_id uuid not null references public.expenses (id) on delete cascade,
  member_id uuid not null references public.group_members (id),
  amount bigint not null check (amount > 0),
  primary key (expense_id, member_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  date date not null,
  from_id uuid not null references public.group_members (id),
  to_id uuid not null references public.group_members (id),
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);

-- Presupuesto personal: privado. "month" nulo = vale para todos los meses.
create table public.personal_budgets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  month text check (month ~ '^\d{4}-\d{2}$'),
  amount bigint not null check (amount > 0),
  unique (profile_id, month)
);

-- La suma de las partes debe ser igual al monto del gasto.
-- Se revisa al final de la transacción, cuando el gasto y sus partes ya están escritos.
create function public.check_expense_shares() returns trigger language plpgsql as $$
declare
  eid uuid := coalesce(new.expense_id, old.expense_id);
  total bigint;
  parts bigint;
begin
  select amount into total from public.expenses where id = eid;
  if total is null then return null; end if; -- el gasto se borró
  select coalesce(sum(amount), 0) into parts from public.expense_shares where expense_id = eid;
  if parts <> total then
    raise exception 'Las partes suman % y el gasto es %', parts, total;
  end if;
  return null;
end $$;

create constraint trigger expense_shares_sum
  after insert or update or delete on public.expense_shares
  deferrable initially deferred
  for each row execute function public.check_expense_shares();

-- ¿Es la persona actual integrante activa del grupo?
create function public.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and profile_id = auth.uid() and status = 'active'
  );
$$;

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.invites enable row level security;
alter table public.categories enable row level security;
alter table public.expenses enable row level security;
alter table public.expense_shares enable row level security;
alter table public.payments enable row level security;
alter table public.personal_budgets enable row level security;

create policy "perfil propio" on public.profiles
  for all using (id = auth.uid()) with check (id = auth.uid());
create policy "perfiles de mis grupos" on public.profiles
  for select using (exists (
    select 1 from public.group_members gm where gm.profile_id = profiles.id and public.is_member(gm.group_id)
  ));

create policy "grupos donde participo" on public.groups
  for select using (public.is_member(id) or created_by = auth.uid());
create policy "crear grupo" on public.groups
  for insert with check (created_by = auth.uid());
create policy "editar grupo" on public.groups
  for update using (public.is_member(id));

create policy "integrantes de mis grupos" on public.group_members
  for all using (public.is_member(group_id)) with check (public.is_member(group_id));
create policy "fundador se suma a su grupo" on public.group_members
  for insert with check (
    profile_id = auth.uid() and exists (select 1 from public.groups g where g.id = group_id and g.created_by = auth.uid())
  );

create policy "invitaciones de mis grupos" on public.invites
  for all using (public.is_member(group_id)) with check (public.is_member(group_id));

create policy "categorías de mis grupos" on public.categories
  for all using (public.is_member(group_id)) with check (public.is_member(group_id));

create policy "gastos de mis grupos" on public.expenses
  for all using (public.is_member(group_id)) with check (public.is_member(group_id));

create policy "partes de mis gastos" on public.expense_shares
  for all using (exists (select 1 from public.expenses e where e.id = expense_id and public.is_member(e.group_id)))
  with check (exists (select 1 from public.expenses e where e.id = expense_id and public.is_member(e.group_id)));

create policy "pagos de mis grupos" on public.payments
  for all using (public.is_member(group_id)) with check (public.is_member(group_id));

-- Solo el dueño lee y escribe su presupuesto. Ninguna otra política lo expone.
create policy "presupuesto solo del dueño" on public.personal_budgets
  for all using (profile_id = auth.uid()) with check (profile_id = auth.uid());

-- Tiempo real para que un gasto nuevo aparezca al instante en el grupo.
alter publication supabase_realtime add table public.expenses, public.expense_shares, public.payments, public.group_members;
