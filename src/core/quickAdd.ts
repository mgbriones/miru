import type { Category, Id, Member } from './types';

/** Texto en minúsculas y sin tildes, para comparar palabras. */
export const norm = (t: string) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Palabras clave por tipo de ícono de categoría. */
const KEYWORDS: Partial<Record<string, string[]>> = {
  super: ['jumbo', 'lider', 'unimarc', 'tottus', 'santa isabel', 'acuenta', 'feria', 'super', 'verdura', 'fruta', 'pan ', 'panaderia', 'carniceria', 'almacen'],
  arriendo: ['arriendo', 'gastos comunes', 'dividendo'],
  servicios: ['luz', 'agua', 'gas', 'internet', 'enel', 'metrogas', 'abastible', 'lipigas', 'celular', 'telefono', 'cuenta', 'wifi', 'entel', 'movistar'],
  transporte: ['uber', 'didi', 'cabify', 'bencina', 'copec', 'shell', 'metro', 'bip', 'taxi', 'estacionamiento', 'peaje', 'tag', 'micro'],
  salidas: ['uber eats', 'sushi', 'pizza', 'restaurant', 'resto', 'bar', 'cerveza', 'cine', 'completo', 'rappi', 'pedidosya', 'almuerzo', 'cena', 'cafe', 'helado', 'empanada', 'asado'],
  hogar: ['detergente', 'aseo', 'ampolleta', 'sodimac', 'easy', 'homecenter', 'mueble', 'limpieza', 'papel higienico', 'cloro'],
  salud: ['clinica', 'farmacia', 'cruz verde', 'salcobrand', 'ahumada', 'doctor', 'dentista', 'medico', 'remedio', 'consulta', 'examen'],
  regalo: ['regalo'],
};

/**
 * Adivina el tipo de gasto por el texto: primero las categorías creadas por el grupo (por su nombre),
 * después las palabras clave. Gana la palabra clave más larga ("uber eats" le gana a "uber").
 * Devuelve undefined si no reconoce nada.
 */
export function guessCategory(text: string, categories: Category[]): Category | undefined {
  const nd = ' ' + norm(text) + ' ';
  let cat = categories.find((c) => !KEYWORDS[c.icon] && (nd.includes(' ' + norm(c.name)) || nd.includes(' ' + norm(c.short))));
  if (cat) return cat;
  let len = 0;
  for (const c of categories) {
    for (const k of KEYWORDS[c.icon] ?? []) {
      if (k.length > len && nd.includes(k.endsWith(' ') ? ' ' + k : k)) { cat = c; len = k.length; }
    }
  }
  return cat;
}

export interface QuickItem {
  line: number;
  description: string;
  amount: number;
  /** Personas entre quienes se divide, si la línea lo dice ("entre Cata y Diego", "solo Fran"). */
  split: Id[] | null;
  categoryId: Id;
  /** false = no se reconoció la categoría y conviene revisarla. */
  guessed: boolean;
  /** Fecha escrita al inicio de la línea ("19/11/2026 Uber 4.994"), en YYYY-MM-DD. */
  date?: string;
  /** Quién pagó, si la línea lo dice ("pagó Diane"). */
  payerId?: Id;
  /** El nombre de "pagó X" cuando no es nadie de la cuenta. */
  payerUnknown?: string;
}

export interface QuickResult {
  items: QuickItem[];
  /** Líneas donde no se encontró un monto. */
  bad: string[];
}

const MONEY = /(\$\s?)?(?<![\w/.,])(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(?:\s*(k|mil|lucas?)\b)?(?![\w/])/gi;
const UNIT = /^\s*(personas?|pers|bolsas?|unidades?|uds?|u\b|kg|kilos?|gr|litros?|lts?|cajas?|packs?|botellas?|noches?|dias?|días?|horas?|hrs?|x\b)/i;

/**
 * Lee varios gastos escritos en texto libre, uno por línea. Ejemplos:
 *   "Super Lider 45.990"  ·  "pizza 18.000 para 2"  ·  "uber 6500 solo Cata"  ·  "cine 12 lucas entre yo y Diego"
 * El monto se elige así: primero un número con $ o k/mil/lucas, después uno con punto de miles y al final el mayor.
 * No se toman números seguidos de unidades (personas, kg…) ni precedidos por "para".
 */
export function parseQuickAdd(text: string, members: Member[], categories: Category[], meId: Id, today?: string): QuickResult {
  const items: QuickItem[] = [];
  const bad: string[] = [];

  const findPeople = (chunk: string): Id[] => {
    const ids: Id[] = [];
    norm(chunk)
      .split(/\s*(?:,|\by\b|\be\b)\s*/)
      .map((w) => w.trim())
      .filter(Boolean)
      .forEach((w) => {
        if (['yo', 'mi', 'tu', 'mio'].includes(w)) {
          if (!ids.includes(meId)) ids.push(meId);
          return;
        }
        const p = members.find((x) => norm(x.name).startsWith(w) || w.startsWith(norm(x.name)));
        if (p && !ids.includes(p.id)) ids.push(p.id);
      });
    return ids;
  };

  String(text ?? '').split('\n').forEach((raw, line) => {
    let s = raw.trim();
    if (!s) return;

    // Fecha al inicio: "19/11", "19/11/2026" (así llegan los gastos leídos desde fotos).
    let date: string | undefined;
    const fd = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s+/);
    if (fd && Number(fd[2]) >= 1 && Number(fd[2]) <= 12 && Number(fd[1]) >= 1 && Number(fd[1]) <= 31) {
      const p2 = (n: string) => n.padStart(2, '0');
      const ref = today ?? new Date().toISOString().slice(0, 10);
      let y = fd[3] ? Number(fd[3].length === 2 ? '20' + fd[3] : fd[3]) : Number(ref.slice(0, 4));
      if (!fd[3] && `${y}-${p2(fd[2])}-${p2(fd[1])}` > ref) y -= 1;
      date = `${y}-${p2(fd[2])}-${p2(fd[1])}`;
      s = s.slice(fd[0].length);
    }

    // "pagó Diane" / "pagado por yo": quién pagó este gasto (solo si es alguien de la cuenta, o "yo").
    let payerId: Id | undefined;
    let payerUnknown: string | undefined;
    const pg = s.match(/\bpag(?:ó|o|ado\s+por)\s+(.+?)(?=\s+(?:s[oó]lo|entre)\b|$)/i);
    if (pg && pg.index !== undefined) {
      const ids = findPeople(pg[1]);
      if (ids.length) payerId = ids[0];
      else if (/^pag(ó|ado)/i.test(pg[0])) payerUnknown = pg[1].trim();
      if (payerId || payerUnknown) s = (s.slice(0, pg.index) + ' ' + s.slice(pg.index + pg[0].length)).trim();
    }

    let split: Id[] | null = null;
    const solo = s.match(/\bs[oó]lo\s+(.+)$/i);
    const entre = s.match(/\bentre\s+(.+)$/i);
    if (solo && solo.index !== undefined) {
      const ids = findPeople(solo[1]);
      if (ids.length) split = ids.slice(0, 1);
      s = s.slice(0, solo.index).trim();
    } else if (entre && entre.index !== undefined) {
      const ids = findPeople(entre[1]);
      if (ids.length) split = ids;
      s = s.slice(0, entre.index).trim();
    }

    let best: RegExpExecArray | null = null;
    let bestScore = -1;
    MONEY.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = MONEY.exec(s))) {
      const after = s.slice(m.index + m[0].length);
      const before = s.slice(0, m.index);
      if (!m[1] && !m[4] && (UNIT.test(after) || /\bpara\s*$/i.test(before))) continue;
      const value = Number(m[2].replace(/\./g, '') + (m[3] ? '.' + m[3] : '')) * (m[4] ? 1000 : 1);
      const score = (m[1] || m[4] ? 3e12 : m[2].includes('.') ? 2e12 : 1e12) + value;
      if (score > bestScore) {
        bestScore = score;
        best = m;
      }
    }
    if (!best) {
      bad.push(raw.trim());
      return;
    }
    let amount = Number(best[2].replace(/\./g, '') + (best[3] ? '.' + best[3] : ''));
    if (best[4]) amount *= 1000;
    amount = Math.round(amount);
    if (!amount) {
      bad.push(raw.trim());
      return;
    }

    let description = (s.slice(0, best.index) + ' ' + s.slice(best.index + best[0].length))
      .replace(/\s+/g, ' ')
      .replace(/[\s\-–:,]+$/, '')
      .trim();
    let cat = guessCategory(description, categories);
    const guessed = !!cat;
    if (!cat) cat = categories.find((c) => c.icon === 'otros') ?? categories[0];
    description = description ? description[0].toUpperCase() + description.slice(1) : cat ? cat.name : 'Gasto';
    items.push({ line, description, amount, split, categoryId: cat ? cat.id : '', guessed, ...(date ? { date } : {}), ...(payerId ? { payerId } : {}), ...(payerUnknown ? { payerUnknown } : {}) });
  });

  return { items, bad };
}
