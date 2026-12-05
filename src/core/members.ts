import { splitEqual } from './split';
import type { Expense, Id, Payment } from './types';

export interface RemovalImpact {
  used: boolean;
  paidCount: number;
  paidTotal: number;
  sharedCount: number;
  paymentCount: number;
}

/** Qué se pierde si se elimina a una persona para siempre. */
export function removalImpact(memberId: Id, expenses: Expense[], payments: Payment[]): RemovalImpact {
  const paid = expenses.filter((e) => e.payerId === memberId);
  const shared = expenses.filter((e) => e.payerId !== memberId && e.shares.some((s) => s.memberId === memberId));
  const pays = payments.filter((p) => p.fromId === memberId || p.toId === memberId);
  return {
    used: paid.length + shared.length + pays.length > 0,
    paidCount: paid.length,
    paidTotal: paid.reduce((t, e) => t + e.amount, 0),
    sharedCount: shared.length,
    paymentCount: pays.length,
  };
}

/**
 * Elimina a una persona para siempre:
 * - borra los gastos que pagó y los pagos donde participa;
 * - la saca de los demás gastos, que pasan a dividirse en partes iguales entre quienes quedan;
 * - borra los gastos que quedan sin nadie.
 */
export function purgeMember(memberId: Id, expenses: Expense[], payments: Payment[]): { expenses: Expense[]; payments: Payment[] } {
  const nextExpenses: Expense[] = [];
  for (const e of expenses) {
    if (e.payerId === memberId) continue;
    if (!e.shares.some((s) => s.memberId === memberId)) {
      nextExpenses.push(e);
      continue;
    }
    const rest = e.shares.map((s) => s.memberId).filter((id) => id !== memberId);
    if (!rest.length) continue;
    nextExpenses.push({ ...e, mode: 'equal', shares: splitEqual(e.amount, rest, e.payerId) });
  }
  return {
    expenses: nextExpenses,
    payments: payments.filter((p) => p.fromId !== memberId && p.toId !== memberId),
  };
}
