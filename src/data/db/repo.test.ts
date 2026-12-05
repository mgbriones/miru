import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { purgeMember } from '../../core';
import { initialData, type AppData } from '../appData';
import { exportSql } from './exportSql';
import { loadData, migrate, saveChanges, tableCounts } from './repo';

let db: PGlite;
let seeded: AppData;

beforeEach(async () => {
  db = await PGlite.create();
  await migrate(db);
  seeded = initialData();
  await saveChanges(db, null, seeded);
});
afterEach(async () => {
  await db.close();
});

/** La base devuelve gastos y pagos por fecha: para comparar, se ordenan por id. */
const byId = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
const sortShares = (e: AppData['expenses'][number]) => ({ ...e, shares: [...e.shares].sort((a, b) => a.memberId.localeCompare(b.memberId)) });
const norm = (d: AppData | null) => d && { ...d, expenses: byId(d.expenses).map(sortShares), payments: byId(d.payments) };

/** Guarda un cambio y devuelve lo que queda en la base. */
async function apply(prev: AppData, next: AppData) {
  await saveChanges(db, prev, next);
  return (await loadData(db))!;
}

describe('base de datos local', () => {
  it('una base vacía no tiene datos', async () => {
    const empty = await PGlite.create();
    await migrate(empty);
    expect(await loadData(empty)).toBeNull();
    await empty.close();
  });

  it('guarda y vuelve a leer los datos de ejemplo tal cual', async () => {
    const loaded = await loadData(db);
    expect(norm(loaded)).toEqual(norm(seeded));
    expect(await tableCounts(db)).toMatchObject({ group_members: 4, categories: 8, expenses: 28, payments: 0, personal_budgets: 1 });
  });

  it('migrar dos veces no rompe nada', async () => {
    await migrate(db);
    expect(norm(await loadData(db))).toEqual(norm(seeded));
  });

  it('agrega, edita y borra un gasto con montos distintos', async () => {
    const [m, c] = seeded.members;
    const exp = { id: crypto.randomUUID(), date: '2026-12-05', description: 'Pizza', categoryId: seeded.categories[4].id, amount: 30000, payerId: m.id, mode: 'amounts' as const, shares: [{ memberId: m.id, amount: 20000 }, { memberId: c.id, amount: 10000 }] };
    const withExp = { ...seeded, expenses: [exp, ...seeded.expenses] };
    let loaded = await apply(seeded, withExp);
    expect(loaded.expenses.find((e) => e.id === exp.id)).toEqual(exp);

    const edited = { ...withExp, expenses: withExp.expenses.map((e) => (e.id === exp.id ? { ...exp, amount: 40000, shares: [{ memberId: m.id, amount: 30000 }, { memberId: c.id, amount: 10000 }] } : e)) };
    loaded = await apply(withExp, edited);
    expect(loaded.expenses.find((e) => e.id === exp.id)?.amount).toBe(40000);

    loaded = await apply(edited, { ...edited, expenses: edited.expenses.filter((e) => e.id !== exp.id) });
    expect(loaded.expenses.some((e) => e.id === exp.id)).toBe(false);
    expect((await tableCounts(db)).expenses).toBe(28);
  });

  it('al agregar un gasto solo escribe ese gasto', async () => {
    const [m] = seeded.members;
    const exp = { id: crypto.randomUUID(), date: '2026-12-05', description: 'Pan', categoryId: seeded.categories[0].id, amount: 2000, payerId: m.id, mode: 'equal' as const, shares: [{ memberId: m.id, amount: 2000 }] };
    const before = (await db.query<{ n: number }>("select count(*)::int as n from expenses where updated_at > created_at")).rows[0].n;
    await saveChanges(db, seeded, { ...seeded, expenses: [exp, ...seeded.expenses] });
    const touched = (await db.query<{ n: number }>("select count(*)::int as n from expenses where updated_at > created_at")).rows[0].n;
    expect(touched).toBe(before);
  });

  it('rechaza un gasto cuyas partes no suman el total y no guarda nada', async () => {
    const [m] = seeded.members;
    const bad = { ...seeded, expenses: [{ id: crypto.randomUUID(), date: '2026-12-05', description: 'Mal', categoryId: seeded.categories[0].id, amount: 1000, payerId: m.id, mode: 'amounts' as const, shares: [{ memberId: m.id, amount: 900 }] }, ...seeded.expenses] };
    await expect(saveChanges(db, seeded, bad)).rejects.toThrow(/Las partes suman 900/);
    expect((await tableCounts(db)).expenses).toBe(28);
  });

  it('registra pagos, cambia el presupuesto y la sesión', async () => {
    const [m, c] = seeded.members;
    const next = {
      ...seeded,
      payments: [{ id: crypto.randomUUID(), date: '2026-12-06', fromId: c.id, toId: m.id, amount: 5000 }],
      budget: 900000,
      session: { name: 'Matías', email: 'prueba@ejemplo.cl' },
      theme: 'bosque',
      groupName: 'Casa',
    };
    const loaded = await apply(seeded, next);
    expect(loaded.payments).toEqual(next.payments);
    expect(loaded.budget).toBe(900000);
    expect(loaded.session).toEqual(next.session);
    expect([loaded.theme, loaded.groupName]).toEqual(['bosque', 'Casa']);

    const noBudget = await apply(next, { ...next, budget: 0 });
    expect(noBudget.budget).toBe(0);
  });

  it('elimina a una persona para siempre junto con sus gastos y pagos', async () => {
    const fran = seeded.members[3];
    const withPay = { ...seeded, payments: [{ id: crypto.randomUUID(), date: '2026-12-06', fromId: seeded.members[0].id, toId: fran.id, amount: 1000 }] };
    await saveChanges(db, seeded, withPay);
    const r = purgeMember(fran.id, withPay.expenses, withPay.payments);
    const next = { ...withPay, ...r, members: withPay.members.filter((m) => m.id !== fran.id) };
    const loaded = await apply(withPay, next);
    expect(loaded.members.map((m) => m.name)).toEqual(['Matías', 'Catalina', 'Diego']);
    expect(byId(loaded.expenses).map(sortShares)).toEqual(byId(next.expenses).map(sortShares));
    expect(loaded.payments).toEqual([]);
  });

  it('borra un tipo de gasto después de mover sus gastos', async () => {
    const [superCat, , , , , , , otros] = seeded.categories;
    const next = {
      ...seeded,
      categories: seeded.categories.filter((c) => c.id !== superCat.id),
      expenses: seeded.expenses.map((e) => (e.categoryId === superCat.id ? { ...e, categoryId: otros.id } : e)),
    };
    const loaded = await apply(seeded, next);
    expect(loaded.categories).toHaveLength(7);
    expect(loaded.expenses.filter((e) => e.categoryId === otros.id)).toHaveLength(6);
  });

  it('exporta SQL con todas las filas, en orden de dependencias', async () => {
    const sql = await exportSql(db);
    expect(sql.match(/insert into public\.expenses /g)).toHaveLength(28);
    expect(sql.indexOf('insert into public.profiles')).toBeLessThan(sql.indexOf('insert into public.groups'));
    expect(sql.indexOf('insert into public.expenses ')).toBeLessThan(sql.indexOf('insert into public.expense_shares'));
    expect(sql).toContain("'Regalo cumpleaños tía'");

    // El mismo SQL carga en una base nueva con el esquema.
    const other = await PGlite.create();
    await migrate(other);
    await other.exec(sql.replace(/public\./g, ''));
    expect((await tableCounts(other)).expense_shares).toBe((await tableCounts(db)).expense_shares);
    await other.close();
  });
});
