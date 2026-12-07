import { monthOf } from './dates';
import type { Expense, Id, Member, Payment } from './types';

export interface MonthSummary {
  /** Total gastado por el grupo en el mes. */
  total: number;
  /** Lo que cada persona pagó de su bolsillo en gastos. */
  paid: Record<Id, number>;
  /** La parte que le toca a cada persona en los gastos. */
  share: Record<Id, number>;
  /** Saldo: positivo = le deben; negativo = debe. Siempre suma 0. */
  net: Record<Id, number>;
  /** Pagos entre integrantes enviados / recibidos. */
  sent: Record<Id, number>;
  received: Record<Id, number>;
  /** Parte de cada persona por categoría. */
  byCategory: Record<Id, Record<Id, number>>;
  /** Total del grupo por categoría. */
  categoryTotal: Record<Id, number>;
}

/**
 * Resumen del mes (o de todo el historial si month es null): saldo = pagó − su parte + pagos enviados − pagos recibidos.
 */
export function summarizeMonth(month: string | null, members: Member[], expenses: Expense[], payments: Payment[]): MonthSummary {
  const s: MonthSummary = { total: 0, paid: {}, share: {}, net: {}, sent: {}, received: {}, byCategory: {}, categoryTotal: {} };
  const ensure = (id: Id) => {
    if (s.net[id] === undefined) {
      s.paid[id] = 0; s.share[id] = 0; s.net[id] = 0; s.sent[id] = 0; s.received[id] = 0; s.byCategory[id] = {};
    }
  };
  members.forEach((m) => ensure(m.id));

  for (const e of expenses) {
    if (month && monthOf(e.date) !== month) continue;
    ensure(e.payerId);
    s.total += e.amount;
    s.paid[e.payerId] += e.amount;
    s.net[e.payerId] += e.amount;
    s.categoryTotal[e.categoryId] = (s.categoryTotal[e.categoryId] ?? 0) + e.amount;
    for (const sh of e.shares) {
      ensure(sh.memberId);
      s.share[sh.memberId] += sh.amount;
      s.net[sh.memberId] -= sh.amount;
      s.byCategory[sh.memberId][e.categoryId] = (s.byCategory[sh.memberId][e.categoryId] ?? 0) + sh.amount;
    }
  }
  for (const p of payments) {
    if (month && monthOf(p.date) !== month) continue;
    ensure(p.fromId); ensure(p.toId);
    s.sent[p.fromId] += p.amount;
    s.received[p.toId] += p.amount;
    s.net[p.fromId] += p.amount;
    s.net[p.toId] -= p.amount;
  }
  return s;
}

export interface Transfer {
  fromId: Id;
  toId: Id;
  amount: number;
}

/**
 * Plan para quedar a mano: empareja al que más debe con al que más le deben.
 * Necesita como máximo (integrantes con saldo − 1) transferencias.
 */
export function settlePlan(net: Record<Id, number>): Transfer[] {
  const entries = Object.entries(net).map(([id, v]) => ({ id, v: Math.round(v) }));
  const creditors = entries.filter((e) => e.v > 0).sort((a, b) => b.v - a.v);
  const debtors = entries.filter((e) => e.v < 0).map((e) => ({ id: e.id, v: -e.v })).sort((a, b) => b.v - a.v);
  const plan: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amount = Math.min(debtors[i].v, creditors[j].v);
    if (amount > 0) plan.push({ fromId: debtors[i].id, toId: creditors[j].id, amount });
    debtors[i].v -= amount;
    creditors[j].v -= amount;
    if (debtors[i].v === 0) i++;
    if (creditors[j].v === 0) j++;
  }
  return plan;
}

/**
 * Cuánto le debe cada persona a otra en el mes, mirando gasto por gasto (sin compensar).
 * owes[a][b] = lo que a le debe a b. Se usa para "Con cada uno".
 */
export function pairwise(month: string | null, expenses: Expense[], payments: Payment[]): Record<Id, Record<Id, number>> {
  const owes: Record<Id, Record<Id, number>> = {};
  const add = (a: Id, b: Id, v: number) => {
    owes[a] ??= {};
    owes[a][b] = (owes[a][b] ?? 0) + v;
  };
  for (const e of expenses) {
    if (month && monthOf(e.date) !== month) continue;
    for (const sh of e.shares) if (sh.memberId !== e.payerId) add(sh.memberId, e.payerId, sh.amount);
  }
  for (const p of payments) {
    if (month && monthOf(p.date) !== month) continue;
    add(p.toId, p.fromId, p.amount);
  }
  return owes;
}

/** Saldo neto entre dos personas: positivo = `other` le debe a `me`. */
export function netWith(owes: Record<Id, Record<Id, number>>, me: Id, other: Id): number {
  return (owes[other]?.[me] ?? 0) - (owes[me]?.[other] ?? 0);
}
