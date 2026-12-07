import { netWith, pairwise } from './balances';
import type { Expense, Id, Member, Payment } from './types';

/**
 * Varias cuentas (grupos) a la vez.
 * Una misma persona puede estar en varias cuentas: se reconoce por su cuenta de Miru (profileId).
 * Quien se agregó solo por nombre no tiene cuenta, así que cuenta como una persona distinta en cada grupo.
 */
export interface AccountView {
  groupId: Id;
  name: string;
  /** Integrante del grupo que corresponde a la persona que usa la app. */
  meId: Id;
  members: Member[];
  expenses: Expense[];
  payments: Payment[];
}

export interface PersonPart {
  groupId: Id;
  memberId: Id;
  /** Positivo: esa persona me debe en este grupo. Negativo: yo le debo. */
  net: number;
}

export interface PersonBalance {
  key: string;
  name: string;
  color: string;
  avatar?: string | null;
  /** Suma de todos los grupos: positivo = me debe, negativo = le debo. */
  total: number;
  /** Detalle por grupo donde compartimos, en el orden de las cuentas. */
  parts: PersonPart[];
}

/** Clave para reconocer a la misma persona en varios grupos. */
export function personKey(groupId: Id, m: Member): string {
  return m.profileId ? 'p:' + m.profileId : 'm:' + groupId + ':' + m.id;
}

/** Lo que cada integrante me debe (positivo) o le debo (negativo) en un grupo, sumando todo el historial. */
export function netsWithMe(a: AccountView): Record<Id, number> {
  const owes = pairwise(null, a.expenses, a.payments);
  const out: Record<Id, number> = {};
  for (const m of a.members) {
    if (m.id === a.meId) continue;
    out[m.id] = Math.round(netWith(owes, a.meId, m.id));
  }
  return out;
}

/** Mi saldo total en un grupo: positivo = me deben, negativo = debo. */
export function myNetIn(a: AccountView): number {
  return Object.values(netsWithMe(a)).reduce((t, v) => t + v, 0);
}

/**
 * Saldo con cada persona sumando todas las cuentas.
 * Incluye a quien está activo en algún grupo o tiene un saldo pendiente; ordena por el monto, de mayor a menor.
 */
export function consolidate(accounts: AccountView[]): PersonBalance[] {
  const byKey = new Map<string, PersonBalance>();
  for (const a of accounts) {
    const nets = netsWithMe(a);
    for (const m of a.members) {
      if (m.id === a.meId) continue;
      const net = nets[m.id] ?? 0;
      if (m.status === 'archived' && net === 0) continue;
      const key = personKey(a.groupId, m);
      const p = byKey.get(key) ?? { key, name: m.name, color: m.color, avatar: m.avatar, total: 0, parts: [] };
      p.total += net;
      p.parts.push({ groupId: a.groupId, memberId: m.id, net });
      byKey.set(key, p);
    }
  }
  return [...byKey.values()].sort((x, y) => Math.abs(y.total) - Math.abs(x.total) || x.name.localeCompare(y.name));
}
