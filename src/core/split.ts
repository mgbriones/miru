import type { Id, Share } from './types';

/**
 * Divide un monto en partes iguales, redondeadas a peso.
 * Lo que sobra por el redondeo lo absorbe quien pagó (si participa); si no, la primera persona.
 * Así la suma de las partes siempre es exactamente el monto.
 */
export function splitEqual(amount: number, memberIds: Id[], payerId: Id): Share[] {
  if (!memberIds.length) return [];
  const base = Math.floor(amount / memberIds.length);
  const rest = amount - base * memberIds.length;
  const absorber = memberIds.includes(payerId) ? payerId : memberIds[0];
  return memberIds.map((memberId) => ({ memberId, amount: base + (memberId === absorber ? rest : 0) }));
}

export type AmountsCheck =
  | { ok: true; shares: Share[] }
  | { ok: false; reason: 'empty' | 'short' | 'over'; diff: number };

/** Valida una división por montos distintos: la suma debe ser igual al total. Las partes en 0 se descartan. */
export function checkAmounts(total: number, entries: Share[]): AmountsCheck {
  const shares = entries.filter((s) => s.amount > 0);
  if (!shares.length) return { ok: false, reason: 'empty', diff: total };
  const sum = shares.reduce((t, s) => t + s.amount, 0);
  if (sum < total) return { ok: false, reason: 'short', diff: total - sum };
  if (sum > total) return { ok: false, reason: 'over', diff: sum - total };
  return { ok: true, shares };
}

/**
 * Reparte lo que falta para llegar al total entre las personas que aún no tienen monto.
 * Devuelve las partes completas (las que ya tenían monto quedan igual).
 */
export function fillRemaining(total: number, entries: Share[]): Share[] {
  const empty = entries.filter((s) => !(s.amount > 0));
  const left = total - entries.reduce((t, s) => t + (s.amount > 0 ? s.amount : 0), 0);
  if (!empty.length || left <= 0) return entries;
  const each = Math.floor(left / empty.length);
  const lastId = empty[empty.length - 1].memberId;
  return entries.map((s) =>
    s.amount > 0 ? s : { ...s, amount: s.memberId === lastId ? left - each * (empty.length - 1) : each },
  );
}

/** Parte de una persona en un gasto (0 si no participa). */
export function shareOf(shares: Share[], memberId: Id): number {
  return shares.find((s) => s.memberId === memberId)?.amount ?? 0;
}
