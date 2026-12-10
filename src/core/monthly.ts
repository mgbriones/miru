import { monthOf, shiftMonth } from './dates';
import type { Expense, Id } from './types';

/** Los últimos `n` meses terminando en el mes de `today`, del más antiguo al actual ("2026-01"…). */
export function lastMonths(today: string, n = 12): string[] {
  const end = monthOf(today);
  return Array.from({ length: n }, (_, i) => shiftMonth(end, i - (n - 1)));
}

export interface MonthSpend {
  month: string;
  /** Suma de las partes de las personas elegidas. */
  total: number;
  /** Gastos en que alguna de esas personas tiene parte. */
  count: number;
  /** Por tipo de gasto (id de categoría de la cuenta). */
  byCategory: Record<Id, number>;
}

export interface SpendSource {
  groupId: Id;
  expenses: Expense[];
}

/**
 * Cuánto gastaron, mes a mes, las personas elegidas: se suma la parte que le toca a cada una en cada gasto
 * (no lo que pagó). Con todas las personas, es el gasto total de las cuentas.
 * `include(groupId, memberId)` dice si esa persona de esa cuenta entra en la suma.
 */
export function monthlySpend(sources: SpendSource[], months: string[], include: (groupId: Id, memberId: Id) => boolean): MonthSpend[] {
  const byMonth = new Map(months.map((m) => [m, { month: m, total: 0, count: 0, byCategory: {} as Record<Id, number> }]));
  for (const s of sources) {
    for (const e of s.expenses) {
      const row = byMonth.get(monthOf(e.date));
      if (!row) continue;
      let part = 0;
      for (const sh of e.shares) if (include(s.groupId, sh.memberId)) part += sh.amount;
      if (part <= 0) continue;
      row.total += part;
      row.count += 1;
      row.byCategory[e.categoryId] = (row.byCategory[e.categoryId] ?? 0) + part;
    }
  }
  return months.map((m) => byMonth.get(m)!);
}

/**
 * Promedio de los meses ya cerrados: sin el mes en curso (va a medias) y sin los meses de antes del primer
 * gasto (cuando aún no se usaba la app), para que no bajen el promedio.
 */
export function closedAverage(rows: MonthSpend[]): number {
  const closed = rows.slice(0, -1);
  const first = closed.findIndex((r) => r.total > 0);
  if (first < 0) return 0;
  const used = closed.slice(first);
  return used.reduce((t, r) => t + r.total, 0) / used.length;
}
