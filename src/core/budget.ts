import type { MonthSummary } from './balances';
import type { Id } from './types';

export interface PersonalClose {
  budget: number;
  /** Tu parte de los gastos del mes. */
  spent: number;
  /** Lo que salió de tu bolsillo: lo que pagaste + pagos enviados − pagos recibidos. */
  outOfPocket: number;
  /** Presupuesto − lo que salió de tu bolsillo. */
  cashNow: number;
  /** Positivo = te deben; negativo = debes. */
  owed: number;
  /** Presupuesto − tu parte. Es lo que tendrás cuando todos queden a mano. */
  endOfMonth: number;
  /** Porcentaje del presupuesto ya consumido. */
  pct: number;
}

/**
 * El cierre del mes de una persona. Se cumple: cashNow + owed = endOfMonth = budget − spent.
 */
export function personalClose(summary: MonthSummary, me: Id, budget: number): PersonalClose {
  const spent = Math.round(summary.share[me] ?? 0);
  const outOfPocket = Math.round((summary.paid[me] ?? 0) + (summary.sent[me] ?? 0) - (summary.received[me] ?? 0));
  const owed = Math.round(summary.net[me] ?? 0);
  return {
    budget,
    spent,
    outOfPocket,
    cashNow: budget - outOfPocket,
    owed,
    endOfMonth: budget - spent,
    pct: budget > 0 ? (spent / budget) * 100 : 0,
  };
}

/** Cuánto se puede gastar por día en lo que queda del mes (día de hoy incluido). */
export function perDay(remaining: number, today: number, daysInMonth: number): number {
  const left = Math.max(1, daysInMonth - today + 1);
  return remaining / left;
}
