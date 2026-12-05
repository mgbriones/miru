import { splitEqual, type Category, type Expense, type Member, type Payment } from '../core';

// Ids fijos (UUID) para los datos de ejemplo, así se pueden cargar igual en la base local y en Supabase.
const uid = (kind: number, n: number) => `00000000-0000-4000-8${String(kind).padStart(3, '0')}-${String(n).padStart(12, '0')}`;
export const GROUP_ID = uid(0, 1);
export const PROFILE_ID = uid(9, 1);
const M = { m: uid(1, 1), c: uid(1, 2), d: uid(1, 3), f: uid(1, 4) };
const C = { super: uid(2, 1), arriendo: uid(2, 2), servicios: uid(2, 3), transporte: uid(2, 4), salidas: uid(2, 5), hogar: uid(2, 6), salud: uid(2, 7), otros: uid(2, 8) };
export const ME = M.m;

export const seedMembers: Member[] = [
  { id: M.m, name: 'Matías', color: '#2f6fed', status: 'active' },
  { id: M.c, name: 'Catalina', color: '#e2543a', status: 'active' },
  { id: M.d, name: 'Diego', color: '#0f8fa3', status: 'active' },
  { id: M.f, name: 'Fran', color: '#7a4ce0', status: 'active' },
];

export const seedCategories: Category[] = [
  { id: C.super, name: 'Supermercado', short: 'Súper', icon: 'super', color: '#2f6fed', tint: '#e6eefd' },
  { id: C.arriendo, name: 'Arriendo', short: 'Arriendo', icon: 'arriendo', color: '#7a4ce0', tint: '#efe9fc' },
  { id: C.servicios, name: 'Cuentas', short: 'Cuentas', icon: 'servicios', color: '#c77800', tint: '#fdf2dd' },
  { id: C.transporte, name: 'Transporte', short: 'Transporte', icon: 'transporte', color: '#0f8fa3', tint: '#dff3f6' },
  { id: C.salidas, name: 'Salidas y comida', short: 'Salidas', icon: 'salidas', color: '#e2543a', tint: '#fde9e4' },
  { id: C.hogar, name: 'Hogar', short: 'Hogar', icon: 'hogar', color: '#8a6a3b', tint: '#f3ece1' },
  { id: C.salud, name: 'Salud', short: 'Salud', icon: 'salud', color: '#d23f83', tint: '#fbe6f0' },
  { id: C.otros, name: 'Otros', short: 'Otros', icon: 'otros', color: '#5e636b', tint: '#ecebe8' },
];

const ALL = seedMembers.map((m) => m.id);

const rows: [string, string, string, number, string, string[] | 'all'][] = [
  ['2026-12-01', 'Arriendo diciembre', 'arriendo', 880000, 'm', 'all'],
  ['2026-12-01', 'Jumbo, compra del mes', 'super', 186400, 'c', 'all'],
  ['2026-12-02', 'Cuenta de luz', 'servicios', 48900, 'd', 'all'],
  ['2026-12-02', 'Internet fibra', 'servicios', 29990, 'm', 'all'],
  ['2026-12-03', 'Uber al aeropuerto', 'transporte', 18600, 'f', ['f', 'd']],
  ['2026-12-03', 'Sushi del viernes', 'salidas', 42800, 'c', ['c', 'm', 'f']],
  ['2026-12-04', 'Farmacia', 'salud', 15900, 'd', ['d']],
  ['2026-12-04', 'Gas licuado', 'servicios', 32000, 'f', 'all'],
  ['2026-12-04', 'Detergente y aseo', 'hogar', 21450, 'm', 'all'],
  ['2026-11-01', 'Arriendo noviembre', 'arriendo', 880000, 'm', 'all'],
  ['2026-11-02', 'Jumbo, compra del mes', 'super', 172300, 'c', 'all'],
  ['2026-11-02', 'Internet fibra', 'servicios', 29990, 'm', 'all'],
  ['2026-11-03', 'Cuenta de luz', 'servicios', 51200, 'd', 'all'],
  ['2026-11-05', 'Cuenta del agua', 'servicios', 18700, 'd', 'all'],
  ['2026-11-09', 'Bencina', 'transporte', 45000, 'd', ['d', 'm']],
  ['2026-11-12', 'Gas licuado', 'servicios', 32000, 'f', 'all'],
  ['2026-11-14', 'Cine', 'salidas', 28000, 'c', ['c', 'f']],
  ['2026-11-15', 'Lider, reposición', 'super', 64800, 'm', 'all'],
  ['2026-11-18', 'Ampolletas y enchufes', 'hogar', 12900, 'f', 'all'],
  ['2026-11-21', 'Asado en la terraza', 'salidas', 76500, 'm', 'all'],
  ['2026-11-22', 'Feria del sábado', 'super', 23500, 'f', 'all'],
  ['2026-11-25', 'Dentista', 'salud', 45000, 'c', ['c']],
  ['2026-11-28', 'Regalo cumpleaños tía', 'otros', 40000, 'd', 'all'],
  ['2026-10-01', 'Arriendo octubre', 'arriendo', 880000, 'm', 'all'],
  ['2026-10-03', 'Jumbo, compra del mes', 'super', 168900, 'c', 'all'],
  ['2026-10-04', 'Cuenta de luz', 'servicios', 49800, 'd', 'all'],
  ['2026-10-04', 'Internet fibra', 'servicios', 29990, 'm', 'all'],
  ['2026-10-18', 'Fondas', 'salidas', 61200, 'f', 'all'],
];

export const seedExpenses: Expense[] = rows.map(([date, description, cat, amount, payer, who], i) => {
  const payerId = M[payer as keyof typeof M];
  const ids = who === 'all' ? ALL : who.map((w) => M[w as keyof typeof M]);
  return { id: uid(3, i + 1), date, description, categoryId: C[cat as keyof typeof C], amount, payerId, mode: 'equal', shares: splitEqual(amount, ids, payerId) };
});

export const seedPayments: Payment[] = [];
