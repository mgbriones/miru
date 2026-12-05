import type { PGlite, Transaction } from '@electric-sql/pglite';
import type { Category, Expense, Member, Payment } from '../../core';
import type { AppData } from '../appData';
import { SCHEMA_SQL } from './schema';

type Q = Pick<Transaction, 'query'>;

/** Crea las tablas si no existen. */
export async function migrate(db: PGlite): Promise<void> {
  await db.exec(SCHEMA_SQL);
}

/** Lee todo el grupo. Devuelve null si la base está vacía. */
export async function loadData(db: PGlite): Promise<AppData | null> {
  const settings = new Map(
    (await db.query<{ key: string; value: unknown }>('select key, value from app_settings')).rows.map((r) => [r.key, r.value]),
  );
  const groupId = settings.get('group_id') as string | undefined;
  const profileId = settings.get('profile_id') as string | undefined;
  if (!groupId || !profileId) return null;

  const group = (await db.query<{ name: string; theme: string }>('select name, theme from groups where id = $1', [groupId])).rows[0];
  if (!group) return null;

  const members = (await db.query<{ id: string; name: string; color: string; status: Member['status']; profile_id: string | null }>(
    'select id, name, color, status, profile_id from group_members where group_id = $1 order by sort, created_at', [groupId],
  )).rows;
  const categories = (await db.query<Category>(
    'select id, name, short, icon, color, tint from categories where group_id = $1 order by sort', [groupId],
  )).rows;
  const expenseRows = (await db.query<{ id: string; date: string; description: string; category_id: string | null; amount: number; payer_id: string; mode: Expense['mode'] }>(
    `select id, date::text as date, description, category_id, amount, payer_id, mode
       from expenses where group_id = $1 order by date desc, created_at desc`, [groupId],
  )).rows;
  const shareRows = (await db.query<{ expense_id: string; member_id: string; amount: number }>(
    `select s.expense_id, s.member_id, s.amount from expense_shares s
       join expenses e on e.id = s.expense_id join group_members m on m.id = s.member_id
      where e.group_id = $1 order by m.sort`, [groupId],
  )).rows;
  const payments = (await db.query<{ id: string; date: string; from_id: string; to_id: string; amount: number }>(
    'select id, date::text as date, from_id, to_id, amount from payments where group_id = $1 order by date desc, created_at desc', [groupId],
  )).rows;
  const budget = (await db.query<{ amount: number }>('select amount from personal_budgets where profile_id = $1 and month is null', [profileId])).rows[0];

  const sharesBy = new Map<string, Expense['shares']>();
  for (const s of shareRows) {
    const list = sharesBy.get(s.expense_id) ?? [];
    list.push({ memberId: s.member_id, amount: Number(s.amount) });
    sharesBy.set(s.expense_id, list);
  }

  return {
    groupId,
    profileId,
    meId: members.find((m) => m.profile_id === profileId)?.id ?? members[0]?.id ?? '',
    session: (settings.get('session') as AppData['session']) ?? null,
    groupName: group.name,
    theme: group.theme,
    members: members.map(({ id, name, color, status }) => ({ id, name, color, status })),
    categories,
    expenses: expenseRows.map((e) => ({
      id: e.id, date: e.date, description: e.description, categoryId: e.category_id ?? '', amount: Number(e.amount),
      payerId: e.payer_id, mode: e.mode, shares: sharesBy.get(e.id) ?? [],
    })),
    payments: payments.map((p) => ({ id: p.id, date: p.date, fromId: p.from_id, toId: p.to_id, amount: Number(p.amount) })),
    budget: budget ? Number(budget.amount) : 0,
    sample: settings.get('sample') === true,
  };
}

/** Guarda en la base solo lo que cambió entre dos estados, en una transacción. */
export async function saveChanges(db: PGlite, prev: AppData | null, next: AppData): Promise<void> {
  await db.transaction(async (tx) => {
    const fresh = !prev || prev.groupId !== next.groupId || prev.profileId !== next.profileId;

    if (fresh || prev.session !== next.session) {
      const name = next.session?.name ?? next.members.find((m) => m.id === next.meId)?.name ?? 'Tú';
      const email = next.session?.email ?? '';
      await tx.query(
        `insert into profiles (id, name, email) values ($1, $2, $3)
         on conflict (id) do update set name = excluded.name, email = case when excluded.email = '' then profiles.email else excluded.email end`,
        [next.profileId, name, email],
      );
      await setSetting(tx, 'session', next.session);
    }
    if (fresh) {
      await setSetting(tx, 'group_id', next.groupId);
      await setSetting(tx, 'profile_id', next.profileId);
    }
    if (fresh || prev.groupName !== next.groupName || prev.theme !== next.theme) {
      await tx.query(
        `insert into groups (id, name, theme, created_by) values ($1, $2, $3, $4)
         on conflict (id) do update set name = excluded.name, theme = excluded.theme`,
        [next.groupId, next.groupName, next.theme, next.profileId],
      );
    }
    if (fresh || prev.sample !== next.sample) await setSetting(tx, 'sample', next.sample);
    if (fresh || prev.budget !== next.budget) {
      await tx.query('delete from personal_budgets where profile_id = $1 and month is null', [next.profileId]);
      if (next.budget > 0) {
        await tx.query('insert into personal_budgets (profile_id, month, amount) values ($1, null, $2)', [next.profileId, next.budget]);
      }
    }

    // Primero se crean o actualizan integrantes y categorías (los gastos apuntan a ellos)…
    const members = diff(prev?.members, next.members, true);
    for (const [i, m] of next.members.entries()) {
      if (!members.changed.has(m.id)) continue;
      await tx.query(
        `insert into group_members (id, group_id, profile_id, name, color, status, sort) values ($1, $2, $3, $4, $5, $6, $7)
         on conflict (id) do update set name = excluded.name, color = excluded.color, status = excluded.status, sort = excluded.sort`,
        [m.id, next.groupId, m.id === next.meId ? next.profileId : null, m.name, m.color, m.status, i],
      );
    }
    const cats = diff(prev?.categories, next.categories, true);
    for (const [i, c] of next.categories.entries()) {
      if (!cats.changed.has(c.id)) continue;
      await tx.query(
        `insert into categories (id, group_id, name, short, icon, color, tint, sort) values ($1, $2, $3, $4, $5, $6, $7, $8)
         on conflict (id) do update set name = excluded.name, short = excluded.short, icon = excluded.icon,
           color = excluded.color, tint = excluded.tint, sort = excluded.sort`,
        [c.id, next.groupId, c.name, c.short, c.icon, c.color, c.tint, i],
      );
    }

    // …después gastos (con sus partes) y pagos…
    const expenses = diff(prev?.expenses, next.expenses);
    for (const e of next.expenses) {
      if (!expenses.changed.has(e.id)) continue;
      await upsertExpense(tx, next, e);
    }
    const payments = diff(prev?.payments, next.payments);
    for (const p of next.payments) {
      if (!payments.changed.has(p.id)) continue;
      await upsertPayment(tx, next, p);
    }

    // …y al final lo que se borró, en orden inverso para no romper referencias.
    for (const id of payments.removed) await tx.query('delete from payments where id = $1', [id]);
    for (const id of expenses.removed) await tx.query('delete from expenses where id = $1', [id]);
    for (const id of cats.removed) await tx.query('delete from categories where id = $1', [id]);
    for (const id of members.removed) await tx.query('delete from group_members where id = $1', [id]);
  });
}

async function upsertExpense(tx: Q, d: AppData, e: Expense) {
  await tx.query(
    `insert into expenses (id, group_id, date, description, category_id, amount, payer_id, mode, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     on conflict (id) do update set date = excluded.date, description = excluded.description, category_id = excluded.category_id,
       amount = excluded.amount, payer_id = excluded.payer_id, mode = excluded.mode, updated_at = now()`,
    [e.id, d.groupId, e.date, e.description, e.categoryId || null, e.amount, e.payerId, e.mode, d.profileId],
  );
  await tx.query('delete from expense_shares where expense_id = $1', [e.id]);
  for (const s of e.shares) {
    await tx.query('insert into expense_shares (expense_id, member_id, amount) values ($1, $2, $3)', [e.id, s.memberId, s.amount]);
  }
}

async function upsertPayment(tx: Q, d: AppData, p: Payment) {
  await tx.query(
    `insert into payments (id, group_id, date, from_id, to_id, amount) values ($1, $2, $3, $4, $5, $6)
     on conflict (id) do update set date = excluded.date, from_id = excluded.from_id, to_id = excluded.to_id, amount = excluded.amount`,
    [p.id, d.groupId, p.date, p.fromId, p.toId, p.amount],
  );
}

async function setSetting(tx: Q, key: string, value: unknown) {
  await tx.query(
    'insert into app_settings (key, value) values ($1, $2) on conflict (key) do update set value = excluded.value',
    [key, JSON.stringify(value ?? null)],
  );
}

/**
 * Compara dos listas por id: qué filas son nuevas o cambiaron y cuáles ya no están.
 * Con `ordered`, un cambio de posición también cuenta (integrantes y categorías guardan su orden en "sort").
 */
function diff<T extends { id: string }>(prev: T[] | undefined, next: T[], ordered = false) {
  const before = new Map((prev ?? []).map((x, i) => [x.id, { x, i }]));
  const changed = new Set<string>();
  next.forEach((x, i) => {
    const old = before.get(x.id);
    if (!old || old.x !== x || (ordered && old.i !== i)) changed.add(x.id);
  });
  const ids = new Set(next.map((x) => x.id));
  const removed = (prev ?? []).filter((x) => !ids.has(x.id)).map((x) => x.id);
  return { changed, removed };
}

/** Cuántas filas hay en cada tabla (para la tarjeta de Ajustes). */
export async function tableCounts(db: PGlite): Promise<Record<string, number>> {
  const tables = ['group_members', 'categories', 'expenses', 'expense_shares', 'payments', 'personal_budgets'];
  const out: Record<string, number> = {};
  for (const t of tables) out[t] = Number((await db.query<{ n: number }>(`select count(*)::int as n from ${t}`)).rows[0].n);
  return out;
}
