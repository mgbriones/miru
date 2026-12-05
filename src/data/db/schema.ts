/**
 * Esquema de la base local (PGlite: Postgres dentro del navegador).
 *
 * Tablas, columnas y restricciones son las mismas de supabase/migrations/0001_esquema_inicial.sql,
 * para que pasar a Supabase sea solo cambiar de cliente. Diferencias, todas propias de Supabase:
 * - profiles.id no apunta a auth.users (aquí no hay Auth);
 * - no hay Row Level Security ni publicación de tiempo real;
 * - app_settings es solo local (sesión y preferencias de este navegador).
 *
 * Si cambias una tabla aquí, cámbiala también en la migración de Supabase.
 */
export const SCHEMA_VERSION = 1;

export const SCHEMA_SQL = /* sql */ `
create table if not exists profiles (
  id uuid primary key,
  name text not null,
  email text not null,
  color text not null default '#2f6fed',
  created_at timestamptz not null default now()
);

create table if not exists groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  currency text not null default 'CLP',
  theme text not null default 'grafito',
  created_by uuid not null references profiles (id),
  created_at timestamptz not null default now()
);

create table if not exists group_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  profile_id uuid references profiles (id) on delete set null,
  name text not null,
  color text not null,
  status text not null default 'active' check (status in ('active', 'archived')),
  sort int not null default 0,
  created_at timestamptz not null default now(),
  unique (group_id, profile_id)
);

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  name text not null,
  short text not null,
  icon text not null,
  color text not null,
  tint text not null,
  sort int not null default 0
);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  date date not null,
  description text not null default '',
  category_id uuid references categories (id) on delete set null,
  amount bigint not null check (amount > 0),
  payer_id uuid not null references group_members (id),
  mode text not null default 'equal' check (mode in ('equal', 'amounts')),
  created_by uuid references profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists expenses_group_date on expenses (group_id, date desc);

create table if not exists expense_shares (
  expense_id uuid not null references expenses (id) on delete cascade,
  member_id uuid not null references group_members (id),
  amount bigint not null check (amount > 0),
  primary key (expense_id, member_id)
);

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references groups (id) on delete cascade,
  date date not null,
  from_id uuid not null references group_members (id),
  to_id uuid not null references group_members (id),
  amount bigint not null check (amount > 0),
  created_at timestamptz not null default now(),
  check (from_id <> to_id)
);

create table if not exists personal_budgets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references profiles (id) on delete cascade,
  month text check (month ~ '^\\d{4}-\\d{2}$'),
  amount bigint not null check (amount > 0),
  unique (profile_id, month)
);

create table if not exists app_settings (
  key text primary key,
  value jsonb not null
);

-- La suma de las partes debe ser igual al monto del gasto (se revisa al cerrar la transacción).
create or replace function check_expense_shares() returns trigger language plpgsql as $$
declare
  eid uuid := coalesce(new.expense_id, old.expense_id);
  total bigint;
  parts bigint;
begin
  select amount into total from expenses where id = eid;
  if total is null then return null; end if;
  select coalesce(sum(amount), 0) into parts from expense_shares where expense_id = eid;
  if parts <> total then
    raise exception 'Las partes suman % y el gasto es %', parts, total;
  end if;
  return null;
end $$;

drop trigger if exists expense_shares_sum on expense_shares;
create constraint trigger expense_shares_sum
  after insert or update or delete on expense_shares
  deferrable initially deferred
  for each row execute function check_expense_shares();

insert into app_settings (key, value) values ('schema_version', '${SCHEMA_VERSION}')
  on conflict (key) do nothing;
`;
