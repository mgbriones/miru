import { norm } from './quickAdd';

/**
 * Lee el texto que entrega el OCR de una foto (boleta, captura del banco o lista) sin IA: con reglas.
 *  · Si el texto usa $ en los montos (bancos, apps), solo cuentan las líneas con $; así no se confunden
 *    años, horas o códigos con montos.
 *  · El signo se interpreta por mayoría: en una cartola casi todo es "-$" (cargos) y lo positivo son abonos,
 *    que se descartan; en una boleta los montos van sin signo y un "-" marca un descuento.
 *  · Los encabezados de fecha ("Jueves 19 de Noviembre 2026", "19/11") fijan la fecha de lo que sigue.
 *  · Se descartan totales, impuestos, medios de pago y datos de la boleta, para no contar dos veces.
 *  · Apps de gastos: "Pagado por X" dice quién pagó, y si la línea del monto no tiene nombre, el nombre
 *    es la línea de arriba.
 */
export interface ReceiptItem {
  description: string;
  amount: number;
  /** YYYY-MM-DD, si la foto lo dice. */
  date?: string;
  /** Quién pagó, si la foto lo dice ("Pagado por Diane"); "yo" si es la persona que usa la app. */
  payer?: string;
}
export interface ReceiptRead {
  /** Nombre del local: la primera línea con letras y sin monto, si la hay (boletas). */
  store: string | null;
  items: ReceiptItem[];
  total: number | null;
}

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTH_RE = '(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t(?:iembre)?)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)';
// "19 de noviembre 2026", "19 nov", "19 de noviembre de 2026"
const DATE_WORDS = new RegExp(`\\b(\\d{1,2})\\s+(?:de\\s+)?${MONTH_RE}\\b\\.?(?:\\s+(?:de\\s+|del\\s+)?(\\d{4}))?`);
// "19/11", "19-11-2026", "19/11/26"
const DATE_NUM = /(?<![\d$.,])(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?![\d.,])/;

// Monto: con $ (o una S que el OCR confundió con $) y signo opcional antes o después.
const CURRENCY = /([-–—])?\s*[$S]\s?(\d{1,3}(?:[.,]\d{3})+|\d{1,8})(?![\d.,])\s*([-–—])?/g;
// Monto al final de la línea, sin $ (boletas): 1.290 · 1,290 · 12.990- (el - final suele ser un descuento).
const END_AMOUNT = /([-–—])?\s*(\d{1,3}(?:[.,]\d{3})+|\d{2,8})\s*([-–—])?\s*$/;
// Líneas que no son gastos: totales, impuestos, pago, datos de la boleta, abonos.
const SKIP = /\b(sub\s*total|total|iva|neto|exento|efectivo|vuelto|cambio|tarjeta\s+de|debito|redcompra|webpay|pago\s+(?:recibido|tarjeta|tc)|abono|devolucion|reverso|rut|boleta|factura|folio|fecha|hora|caja|cajer[oa]|transacc?ion|autorizacion|cuotas?|puntos|ahorro|saldo|cupo|nro|ticket|sucursal|giro|telefono|fono)\b/;
const PAID_BY = /\bpagad[oa]\s+por\s+(.+?)[\s\-–—]*$/i;
/** "Matias Briones (yo)" → "yo"; "Diane" → "Diane". */
const payerName = (raw: string) => (/\(\s*yo\s*\)/i.test(raw) ? 'yo' : raw.replace(/[^\p{L}\s'.-]/gu, '').trim() || undefined);
const DISCOUNT = /\b(dcto|descuento|desc\.?|rebaja)\b/;
const TOTAL = /^\s*(total(\s+a\s+pagar)?|monto\s+total)\b/;
// Intermediarios de pago que el banco antepone al comercio: "Payu *Uber", "Dp*Falabella", "Merpago*Lumiere".
const PROCESSOR = /^(payu|pyu|dp|tuu|merpago|mercadopago|mpago|mp|sumup|paypal|getnet|flow|klap|khipu|webpay|transbank|sq|pp)\s*\*\s*/i;
// Nombres que el banco corta: se completan para que se lean bien (y se adivine mejor el tipo de gasto).
const ALIASES: [RegExp, string][] = [
  [/^uber\s*e(a(ts?)?)?$/i, 'Uber Eats'],
  [/^uber\s*(tr(ip)?|rides?)?$/i, 'Uber'],
  [/^uberrides?$/i, 'Uber'],
];

/** Arregla confusiones típicas del OCR dentro de los números: O por 0, l o I por 1. */
function fixDigits(line: string): string {
  // Se repite hasta que no cambie: en "6.5OO" la segunda O es número recién cuando la primera ya es 0.
  let prev = '';
  let s = line;
  while (s !== prev) {
    prev = s;
    s = s.replace(/(?<=\d[.,]?)[Oo]|[Oo](?=[.,]?\d)/g, '0').replace(/(?<=\d)[lI]|[lI](?=\d{2})/g, '1');
  }
  return s;
}

const toAmount = (raw: string) => Number(raw.replace(/[.,]/g, ''));
const letters = (s: string) => norm(s).match(/[a-z]/g)?.length ?? 0;
const pad = (n: number) => String(n).padStart(2, '0');

/** Fecha de la línea, si tiene una. Sin año: el más reciente que no quede en el futuro. */
function findDate(line: string, today: string): { date: string; index: number; length: number } | null {
  const n = norm(line);
  const rel = n.match(/^\s*(hoy|ayer|anteayer|antes de ayer)\s*$/);
  if (rel) {
    const t = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1, Number(today.slice(8, 10)));
    t.setDate(t.getDate() - (rel[1] === 'hoy' ? 0 : rel[1] === 'ayer' ? 1 : 2));
    return { date: `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`, index: 0, length: line.length };
  }
  let d: number, m: number, y: number | undefined, index: number, length: number;
  const w = n.match(DATE_WORDS);
  const k = w ? null : line.match(DATE_NUM);
  if (w && w.index !== undefined) {
    d = Number(w[1]);
    m = MONTHS.findIndex((x) => x.startsWith(w[2].slice(0, 3))) + 1;
    y = w[3] ? Number(w[3]) : undefined;
    index = w.index;
    length = w[0].length;
  } else if (k && k.index !== undefined) {
    d = Number(k[1]);
    m = Number(k[2]);
    y = k[3] ? Number(k[3].length === 2 ? '20' + k[3] : k[3]) : undefined;
    index = k.index;
    length = k[0].length;
  } else return null;
  if (!m || m > 12 || !d || d > 31) return null;
  const ty = Number(today.slice(0, 4));
  if (!y || y < 2000 || y > ty + 1) y = `${ty}-${pad(m)}-${pad(d)}` > today ? ty - 1 : ty;
  return { date: `${y}-${pad(m)}-${pad(d)}`, index, length };
}

/** Limpia el nombre del comercio: restos de íconos al inicio, intermediarios de pago y nombres cortados. */
function cleanName(raw: string): string {
  let s = raw.replace(/\s+/g, ' ').trim();
  // Restos de un ícono a la izquierda: "| 3 Payu", "[e Payu", "au. Payu", "| ES Decathlon".
  const junk = /^[|[\]{}()<>«»•·*_=~#@/\\—–-]/.test(s);
  s = s.replace(/^[|[\]{}()<>«»•·*_=~#@/\\—–\s-]+/, '');
  for (let i = 0; i < 2; i++) {
    const t = s.match(/^(\S+)\s+(.*)$/);
    if (!t || letters(t[2]) < 3) break;
    if ((junk && /^[\w[\]]{1,2}$/.test(t[1])) || /^[a-z]{1,3}\.$/.test(t[1]) || /^[[\]]/.test(t[1])) s = t[2];
    else break;
  }
  s = s.replace(PROCESSOR, '').replace(/[\s\-–:.,$*|]+$/, '').trim();
  for (const [re, name] of ALIASES) if (re.test(s)) return name;
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

export function readReceipt(text: string, today: string): ReceiptRead {
  const lines = String(text ?? '').split('\n').map((l) => fixDigits(l.replace(/\s+/g, ' ').trim())).filter(Boolean);

  // ¿El texto usa $? Entonces solo cuentan los montos con $. ¿Y casi todos van con "-"? Entonces son cargos.
  const withCurrency = lines.map((l) => [...l.matchAll(CURRENCY)]);
  const currencyLines = withCurrency.filter((ms) => ms.length > 0).length;
  const currencyMode = currencyLines >= 2 || (currencyLines === 1 && lines.length <= 3);
  const signs = withCurrency.flat().map((m) => (m[1] || m[3] ? -1 : 1));
  const negativesAreCharges = currencyMode && signs.filter((x) => x < 0).length > signs.length / 2;

  const items: ReceiptItem[] = [];
  let total: number | null = null;
  let store: string | null = null;
  let current: string | undefined;
  // Última línea con letras y sin monto: en apps de gastos es el nombre del gasto que viene abajo.
  let title: string | null = null;
  let lastLine = -1;

  lines.forEach((line, i) => {
    const n = norm(line);
    let amount: number;
    let negative: boolean;
    let rest: string;
    let lineDate: string | undefined;
    if (currencyMode) {
      const ms = withCurrency[i];
      const m = ms[ms.length - 1];
      if (!m || m.index === undefined) {
        const f = findDate(line, today);
        const pb = line.match(PAID_BY);
        const last = items[items.length - 1];
        if (f) { current = f.date; title = null; }
        // "Pagado por X" suelto justo debajo de un gasto que no lo traía: es de ese gasto.
        else if (pb && last && !last.payer && lastLine === i - 1) last.payer = payerName(pb[1]);
        else if (!pb && letters(line) >= 2 && !SKIP.test(n)) title = line;
        return;
      }
      amount = toAmount(m[2]);
      negative = !!(m[1] || m[3]);
      rest = line.slice(0, m.index) + ' ' + line.slice(m.index + m[0].length);
    } else {
      // Sin $: primero se saca la fecha y la hora, para que el año o los minutos no parezcan un monto.
      const f = findDate(line, today);
      const body = (f ? line.slice(0, f.index) + ' ' + line.slice(f.index + f.length) : line).replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ').trim();
      const m = body.match(END_AMOUNT);
      if (!m) {
        if (f) current = f.date;
        else if (!store && i < 4 && letters(line) >= 3 && !SKIP.test(n)) store = line.replace(/[^\p{L}\d&' .-]/gu, '').trim() || null;
        return;
      }
      amount = toAmount(m[2]);
      negative = !!(m[1] || m[3]);
      rest = body.slice(0, m.index);
      lineDate = f?.date;
    }
    if (amount < 10 || amount > 50_000_000) return;
    if (TOTAL.test(n)) { total = amount; return; }
    if (SKIP.test(n) || DISCOUNT.test(n)) return;
    // Cartola: los positivos son abonos. Boleta: un negativo es un descuento.
    if (negativesAreCharges ? !negative : negative) return;

    // Si la misma línea trae su fecha ("19/11 Uber -$3.000"), manda esa.
    const f = findDate(rest, today);
    let date = lineDate ?? current;
    if (f) {
      date = f.date;
      rest = rest.slice(0, f.index) + ' ' + rest.slice(f.index + f.length);
    }
    // "Pagado por Diane": quién pagó. Se saca del nombre.
    let payer: string | undefined;
    const pb = rest.match(PAID_BY);
    if (pb && pb.index !== undefined) {
      payer = payerName(pb[1]);
      rest = rest.slice(0, pb.index);
    }
    let description = cleanName(rest.replace(/^[\d\s.,x*#-]+(?=\p{L})/u, (p) => (/\d{3}/.test(p) ? p : '')));
    // Sin nombre en la línea del monto: el nombre es la línea de arriba.
    if (letters(description) < 2 && title) description = cleanName(title);
    title = null;
    // Sin letras (códigos, "2 x 1.290") no es un gasto.
    if (letters(description) < 2) return;
    items.push({ description, amount, ...(date ? { date } : {}), ...(payer ? { payer } : {}) });
    lastLine = i;
  });
  return { store, items, total };
}

/**
 * Junta lo leído de varias fotos sin contar dos veces lo que aparece en el borde de dos capturas
 * seguidas: de cada gasto (fecha, nombre, monto) se toma la mayor cantidad de veces que aparece en una
 * misma foto, no la suma. Un gasto sin fecha (cortado arriba de la captura) que ya aparece con fecha en
 * otra foto también se descarta.
 */
export function mergeReads(reads: ReceiptRead[]): ReceiptItem[] {
  const key = (it: ReceiptItem) => `${it.date ?? ''}|${norm(it.description)}|${it.amount}`;
  const loose = (it: ReceiptItem) => `${norm(it.description)}|${it.amount}`;
  const max = new Map<string, number>();
  reads.forEach((r) => {
    const count = new Map<string, number>();
    r.items.forEach((it) => count.set(key(it), (count.get(key(it)) ?? 0) + 1));
    count.forEach((c, k) => max.set(k, Math.max(max.get(k) ?? 0, c)));
  });
  const dated = new Set(reads.flatMap((r, i) => r.items.filter((it) => it.date).map((it) => `${i}|${loose(it)}`)));
  const out: ReceiptItem[] = [];
  const used = new Map<string, number>();
  reads.forEach((r, i) => {
    r.items.forEach((it) => {
      const k = key(it);
      if (!it.date && reads.some((_, j) => j !== i && dated.has(`${j}|${loose(it)}`))) return;
      if ((used.get(k) ?? 0) >= (max.get(k) ?? 0)) return;
      used.set(k, (used.get(k) ?? 0) + 1);
      out.push(it);
    });
  });
  return out;
}

const fmtDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
// "solo", "entre" y "para" significan algo en Varios gastos (con quién se divide): se quitan de los nombres.
const clean = (d: string) => d.replace(/\b(s[oó]lo|entre|para)\b/gi, '').replace(/\s+/g, ' ').trim();

/** Línea para "Varios gastos": "19/11/2026 Uber $4994 pagó Diane" (fecha y quién pagó, solo si la foto los dice). */
export const itemLine = (it: ReceiptItem, nombre: string) =>
  `${it.date ? fmtDate(it.date) + ' ' : ''}${clean(it.description) || nombre} $${it.amount}${it.payer ? ' pagó ' + it.payer : ''}`;

/**
 * Convierte una foto en líneas para "Varios gastos". Con `soloTotal`, una sola línea con el total de la
 * boleta (si no se encontró total, la suma de los productos).
 */
export function receiptLines(r: ReceiptRead, soloTotal: boolean, nombre: string): string[] {
  if (soloTotal) {
    const t = r.total ?? r.items.reduce((s, it) => s + it.amount, 0);
    const date = r.items.find((it) => it.date)?.date;
    return t ? [itemLine({ description: r.store ?? nombre, amount: t, date }, nombre)] : [];
  }
  return r.items.map((it) => itemLine(it, nombre));
}
