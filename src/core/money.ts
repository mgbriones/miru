/** Formatea un monto en pesos chilenos: 18000 → "$18.000", -500 → "−$500". */
export function clp(n: number): string {
  const r = Math.round(n);
  const sign = r < 0 ? '−' : '';
  return sign + '$' + Math.abs(r).toLocaleString('es-CL');
}

/** Deja solo los dígitos de un texto: "$1.200.000" → "1200000". */
export function digits(v: string | number | null | undefined): string {
  return String(v ?? '').replace(/\D/g, '');
}

/** Convierte lo que escribió la persona en un entero en pesos (0 si no hay número). */
export function toAmount(v: string | number | null | undefined): number {
  const d = digits(v).slice(0, 12);
  return d ? Number(d) : 0;
}

/** Muestra un número escrito con puntos de miles mientras se tipea. */
export function formatTyping(v: string): string {
  const d = digits(v);
  return d ? Number(d).toLocaleString('es-CL') : '';
}
