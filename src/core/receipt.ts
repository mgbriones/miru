import { norm } from './quickAdd';

/**
 * Lee el texto de una boleta o una lista (el que entrega el OCR de una foto) sin IA: con reglas.
 * Cada línea con un monto al final es un producto, salvo las de totales, impuestos o medio de pago,
 * que se descartan para no contar dos veces. El TOTAL se guarda aparte.
 */
export interface ReceiptItem { description: string; amount: number }
export interface ReceiptRead {
  /** Nombre del local: la primera línea con letras y sin monto, si la hay. */
  store: string | null;
  items: ReceiptItem[];
  total: number | null;
}

// Monto al final de la línea: 1.290 · 1,290 · $1290 · 12.990- (el - final suele ser un descuento).
const END_AMOUNT = /(-)?\s*\$?\s*(\d{1,3}(?:[.,]\d{3})+|\d{2,8})\s*(-)?\s*$/;
// Líneas que no son productos: totales, impuestos, pago, datos de la boleta.
const SKIP = /\b(sub\s*total|total|iva|neto|exento|efectivo|vuelto|cambio|tarjeta|debito|credito|redcompra|webpay|pago|pagado|rut|boleta|factura|folio|fecha|hora|caja|cajer[oa]|transacc?ion|autorizacion|cuotas?|puntos|ahorro|saldo|nro|ticket|sucursal|giro|telefono|fono)\b/;
const DISCOUNT = /\b(dcto|descuento|desc\.?|rebaja|oferta)\b/;
const TOTAL = /^\s*(total(\s+a\s+pagar)?|monto\s+total)\b/;

/** Arregla confusiones típicas del OCR dentro de los números: O por 0, l o I por 1. */
const fixDigits = (line: string) => {
  // Se repite hasta que no cambie: en "6.5OO" la segunda O es número recién cuando la primera ya es 0.
  let prev = '';
  let s = line;
  while (s !== prev) {
    prev = s;
    s = s.replace(/(?<=\d[.,]?)[Oo]|[Oo](?=[.,]?\d)/g, '0').replace(/(?<=\d)[lI]|[lI](?=\d{2})/g, '1');
  }
  return s;
};

const toAmount = (raw: string) => Number(raw.replace(/[.,]/g, ''));
const letters = (s: string) => norm(s).match(/[a-z]/g)?.length ?? 0;

export function readReceipt(text: string): ReceiptRead {
  const items: ReceiptItem[] = [];
  let total: number | null = null;
  let store: string | null = null;
  const lines = String(text ?? '').split('\n').map((l) => fixDigits(l.replace(/\s+/g, ' ').trim())).filter(Boolean);

  lines.forEach((line, i) => {
    const n = norm(line);
    const m = line.match(END_AMOUNT);
    if (!m) {
      // El local suele estar en las primeras líneas, con letras y sin montos.
      if (!store && i < 4 && letters(line) >= 3 && !SKIP.test(n)) store = line.replace(/[^\p{L}\d&' .-]/gu, '').trim() || null;
      return;
    }
    const amount = toAmount(m[2]);
    if (amount < 10 || amount > 50_000_000) return;
    if (TOTAL.test(n)) { total = amount; return; }
    if (SKIP.test(n) || DISCOUNT.test(n) || m[1] || m[3]) return;
    const description = line.slice(0, m.index).replace(/^[\d\s.,x*#-]+(?=\p{L})/u, '').replace(/[\s\-–:.,$*]+$/, '').trim();
    // Sin letras (códigos, "2 x 1.290") no es un producto.
    if (letters(description) < 2) return;
    items.push({ description, amount });
  });
  return { store, items, total };
}

/**
 * Convierte lo leído en líneas para "Varios gastos" ("descripción $monto"). Con `soloTotal`, una sola
 * línea con el total de la boleta (si no se encontró total, la suma de los productos).
 */
export function receiptLines(r: ReceiptRead, soloTotal: boolean, nombre: string): string[] {
  // "solo", "entre" y "para" significan algo en Varios gastos (con quién se divide): se quitan de los nombres.
  const clean = (d: string) => d.replace(/\b(s[oó]lo|entre|para)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (soloTotal) {
    const t = r.total ?? r.items.reduce((s, it) => s + it.amount, 0);
    return t ? [`${clean(r.store ?? nombre) || nombre} $${t}`] : [];
  }
  return r.items.map((it) => `${clean(it.description) || nombre} $${it.amount}`);
}
