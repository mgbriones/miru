import { personKey, type AccountView } from '../core';
import type { AppData } from '../data/appData';
import { useStore } from '../data/store';
import { Icon } from './Icon';

/** Color de cada cuenta (por su posición en la lista): [color, tinte]. */
const ACC_COLORS: [string, string][] = [
  ['#7a4ce0', '#efe9fc'], ['#0f8fa3', '#dff3f6'], ['#c77800', '#fdf2dd'],
  ['#e2543a', '#fde9e4'], ['#2f8a3c', '#e3f3e5'], ['#d23f83', '#fbe6f0'],
];

export interface Acc {
  g: AppData;
  view: AccountView;
  color: string;
  tint: string;
}

/** Todas las cuentas de la persona, con su color y su vista para calcular saldos. */
export function useAccounts() {
  const { groups } = useStore();
  const accs: Acc[] = groups.map((g, i) => {
    const [color, tint] = ACC_COLORS[i % ACC_COLORS.length];
    return {
      g, color, tint,
      view: { groupId: g.groupId, name: g.groupName, meId: g.meId, members: g.members, expenses: g.expenses, payments: g.payments },
    };
  });
  const byId = new Map(accs.map((a) => [a.g.groupId, a]));
  return { accs, byId, multi: accs.length > 1 };
}

/** Las cuentas que se ven con el filtro actual ("all" = todas). */
export function inScope(accs: Acc[], acc: string): Acc[] {
  return acc === 'all' ? accs : accs.filter((a) => a.g.groupId === acc);
}

/** Nombres dentro de una cuenta: "Tú" para la persona que usa la app. */
export function namesFor(g: AppData) {
  const byId = new Map(g.members.map((m) => [m.id, m]));
  const name = (id: string) => (id === g.meId ? 'Tú' : byId.get(id)?.name ?? 'Alguien');
  return { byId, name, me: g.meId };
}

/** Etiqueta de color con el nombre de la cuenta. */
export function AccTag({ acc }: { acc?: Acc }) {
  if (!acc) return null;
  return <span className="acc-tag" style={{ background: acc.tint, color: acc.color }}>{acc.g.groupName}</span>;
}

/** Ícono de la cuenta, con su color. */
export function AccTile({ acc, size = 42 }: { acc: Acc; size?: number }) {
  return (
    <span className="icon-tile" style={{ background: acc.tint, color: acc.color, width: size, height: size }}>
      <Icon name="arriendo" />
    </span>
  );
}

export interface Payer { key: string; name: string; color: string; avatar?: string | null }

/**
 * Personas que pueden haber pagado algo en las cuentas dadas: la misma persona en varias cuentas es una
 * sola (por su cuenta de Miru). Tú primero; el resto por nombre.
 */
export function payersOf(accs: Acc[]): Payer[] {
  const out = new Map<string, Payer>();
  let meKey = '';
  for (const a of accs) {
    const payers = new Set(a.g.expenses.map((e) => e.payerId));
    for (const m of a.g.members) {
      if (m.status !== 'active' && !payers.has(m.id)) continue;
      const key = personKey(a.g.groupId, m);
      if (m.id === a.g.meId) meKey = key;
      if (!out.has(key)) out.set(key, { key, name: m.id === a.g.meId ? 'Tú' : m.name, color: m.color, avatar: m.avatar });
    }
  }
  return [...out.values()].sort((x, y) => (x.key === meKey ? -1 : y.key === meKey ? 1 : x.name.localeCompare(y.name)));
}

/** ¿El gasto lo pagó esta persona? (`payer` es la clave de payersOf) */
export function paidBy(a: Acc, memberId: string, payer: string): boolean {
  const m = a.g.members.find((x) => x.id === memberId);
  return !!m && personKey(a.g.groupId, m) === payer;
}

/** Cuántos movimientos (gastos y pagos) hay en esas cuentas, fechas y pagador; lo mismo que muestra Gastos. */
export function countMovements(scope: Acc[], range: { from: string; to: string }, payer: string): number {
  const inRange = (d: string) => d >= range.from && d <= range.to;
  return scope.reduce((t, a) =>
    t + a.g.expenses.filter((e) => inRange(e.date) && (payer === 'all' || paidBy(a, e.payerId, payer))).length
      + a.g.payments.filter((p) => inRange(p.date) && (payer === 'all' || paidBy(a, p.fromId, payer))).length, 0);
}
