import type { AccountView } from '../core';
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
