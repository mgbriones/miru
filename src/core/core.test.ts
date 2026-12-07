import { describe, expect, it } from 'vitest';
import {
  checkAmounts, clp, fillRemaining, parseQuickAdd, personalClose, purgeMember, removalImpact,
  settlePlan, splitEqual, summarizeMonth, toAmount, pairwise, netWith, consolidate, myNetIn, personKey,
  type Category, type Expense, type Member, type Payment,
} from './index';

const members: Member[] = [
  { id: 'm', name: 'Matías', color: '#2f6fed', status: 'active' },
  { id: 'c', name: 'Catalina', color: '#e2543a', status: 'active' },
  { id: 'd', name: 'Diego', color: '#0f8fa3', status: 'active' },
  { id: 'f', name: 'Fran', color: '#7a4ce0', status: 'active' },
];
const cats: Category[] = [
  { id: 'super', name: 'Supermercado', short: 'Súper', icon: 'super', color: '', tint: '' },
  { id: 'salidas', name: 'Salidas y comida', short: 'Salidas', icon: 'salidas', color: '', tint: '' },
  { id: 'transporte', name: 'Transporte', short: 'Transporte', icon: 'transporte', color: '', tint: '' },
  { id: 'viaje', name: 'Viaje a Pucón', short: 'Pucón', icon: 'viaje', color: '', tint: '' },
  { id: 'otros', name: 'Otros', short: 'Otros', icon: 'otros', color: '', tint: '' },
];
const sum = (xs: { amount: number }[]) => xs.reduce((t, x) => t + x.amount, 0);
const expense = (id: string, amount: number, payerId: string, ids: string[], date = '2026-12-02'): Expense => ({
  id, date, description: id, categoryId: 'super', amount, payerId, mode: 'equal', shares: splitEqual(amount, ids, payerId),
});

describe('dinero', () => {
  it('formatea en pesos chilenos', () => {
    expect(clp(18000)).toBe('$18.000');
    expect(clp(-500)).toBe('−$500');
    expect(toAmount('$1.200.000')).toBe(1200000);
  });
});

describe('división en partes iguales', () => {
  it('reparte exacto y el redondeo lo absorbe quien pagó', () => {
    const s = splitEqual(10000, ['m', 'c', 'd'], 'c');
    expect(sum(s)).toBe(10000);
    expect(s.find((x) => x.memberId === 'c')?.amount).toBe(3334);
    expect(s.find((x) => x.memberId === 'm')?.amount).toBe(3333);
  });
  it('si quien pagó no participa, absorbe la primera persona', () => {
    const s = splitEqual(100, ['c', 'd', 'f'], 'm');
    expect(sum(s)).toBe(100);
    expect(s[0].amount).toBe(34);
  });
});

describe('división por montos distintos', () => {
  it('exige que la suma sea exacta', () => {
    expect(checkAmounts(30000, [{ memberId: 'm', amount: 15000 }])).toEqual({ ok: false, reason: 'short', diff: 15000 });
    expect(checkAmounts(30000, [{ memberId: 'm', amount: 45000 }])).toEqual({ ok: false, reason: 'over', diff: 15000 });
    const ok = checkAmounts(30000, [{ memberId: 'm', amount: 20000 }, { memberId: 'c', amount: 10000 }, { memberId: 'd', amount: 0 }]);
    expect(ok.ok && ok.shares.length).toBe(2);
  });
  it('reparte lo que falta entre quienes no tienen monto', () => {
    const r = fillRemaining(30000, [{ memberId: 'm', amount: 15000 }, { memberId: 'c', amount: 0 }, { memberId: 'd', amount: 0 }, { memberId: 'f', amount: 0 }]);
    expect(r.map((x) => x.amount)).toEqual([15000, 5000, 5000, 5000]);
    const odd = fillRemaining(100, [{ memberId: 'm', amount: 0 }, { memberId: 'c', amount: 0 }, { memberId: 'd', amount: 0 }]);
    expect(sum(odd)).toBe(100);
  });
});

describe('saldos', () => {
  const expenses = [expense('a', 30000, 'm', ['m', 'c', 'd']), expense('b', 12000, 'c', ['c', 'd'])];
  const payments: Payment[] = [{ id: 'p', date: '2026-12-03', fromId: 'd', toId: 'm', amount: 5000 }];

  it('los saldos del grupo suman 0', () => {
    const s = summarizeMonth('2026-12', members, expenses, payments);
    expect(Object.values(s.net).reduce((t, v) => t + v, 0)).toBe(0);
    expect(s.net.m).toBe(30000 - 10000 - 5000);
    expect(s.total).toBe(42000);
  });
  it('ignora otros meses', () => {
    const s = summarizeMonth('2026-11', members, expenses, payments);
    expect(s.total).toBe(0);
  });
  it('el plan de pagos deja a todos a mano con pocas transferencias', () => {
    const s = summarizeMonth('2026-12', members, expenses, payments);
    const plan = settlePlan(s.net);
    const after = { ...s.net };
    plan.forEach((t) => { after[t.fromId] += t.amount; after[t.toId] -= t.amount; });
    expect(Object.values(after).every((v) => v === 0)).toBe(true);
    expect(plan.length).toBeLessThanOrEqual(members.length - 1);
  });
  it('calcula cuánto debe cada uno con cada otro', () => {
    const owes = pairwise('2026-12', expenses, payments);
    expect(netWith(owes, 'm', 'c')).toBe(10000);
    expect(netWith(owes, 'm', 'd')).toBe(10000 - 5000);
  });
});

describe('presupuesto personal', () => {
  it('el cierre es presupuesto menos tu parte, y cuadra con lo que tienes hoy más lo que te deben', () => {
    const expenses = [expense('a', 30000, 'm', ['m', 'c', 'd']), expense('b', 12000, 'c', ['m', 'c'])];
    const s = summarizeMonth('2026-12', members, expenses, []);
    const close = personalClose(s, 'm', 100000);
    expect(close.spent).toBe(16000);
    expect(close.endOfMonth).toBe(84000);
    expect(close.cashNow + close.owed).toBe(close.endOfMonth);
  });
});

describe('eliminar integrantes', () => {
  const expenses = [expense('a', 30000, 'f', ['m', 'f']), expense('b', 9000, 'm', ['m', 'c', 'f']), expense('c', 5000, 'c', ['f'])];
  const payments: Payment[] = [{ id: 'p', date: '2026-12-03', fromId: 'm', toId: 'f', amount: 1000 }];

  it('muestra el impacto antes de borrar', () => {
    expect(removalImpact('f', expenses, payments)).toEqual({ used: true, paidCount: 1, paidTotal: 30000, sharedCount: 2, paymentCount: 1 });
    expect(removalImpact('d', expenses, payments).used).toBe(false);
  });
  it('borra lo que pagó, la saca de los gastos compartidos y reparte en partes iguales', () => {
    const r = purgeMember('f', expenses, payments);
    expect(r.payments).toHaveLength(0);
    expect(r.expenses.map((e) => e.id)).toEqual(['b']);
    expect(r.expenses[0].shares.map((s) => s.amount)).toEqual([4500, 4500]);
  });
});

describe('carga rápida', () => {
  const parse = (t: string) => parseQuickAdd(t, members, cats, 'm');

  it('elige el número que parece dinero', () => {
    expect(parse('pizza 18.000 para 2').items[0].amount).toBe(18000);
    expect(parse('asado 4 personas 32000').items[0].amount).toBe(32000);
    expect(parse('cine 12 lucas').items[0].amount).toBe(12000);
    expect(parse('Super Lider 45.990').items[0].amount).toBe(45990);
    expect(parse('bencina $25k').items[0].amount).toBe(25000);
  });
  it('adivina la categoría y marca las que no reconoce', () => {
    const r = parse('uber 6500\nalgo raro 3000\npasajes pucón 80000');
    expect(r.items.map((i) => i.categoryId)).toEqual(['transporte', 'otros', 'viaje']);
    expect(r.items[1].guessed).toBe(false);
  });
  it('entiende "solo" y "entre"', () => {
    const r = parse('uber 6500 solo Cata\nsushi 30.000 entre yo y Diego');
    expect(r.items[0].split).toEqual(['c']);
    expect(r.items[1].split).toEqual(['m', 'd']);
  });
  it('reporta las líneas sin monto', () => {
    expect(parse('pan\n').bad).toEqual(['pan']);
  });
});

describe('varias cuentas', () => {
  // Matías y Catalina comparten dos cuentas; Diego está solo en la primera (sin cuenta de Miru).
  const depa: Member[] = [
    { id: 'm1', name: 'Matías', color: '', status: 'active', profileId: 'P-mati' },
    { id: 'c1', name: 'Catalina', color: '', status: 'active', profileId: 'P-cata' },
    { id: 'd1', name: 'Diego', color: '', status: 'active', profileId: null },
  ];
  const emp: Member[] = [
    { id: 'm2', name: 'Matías', color: '', status: 'active', profileId: 'P-mati' },
    { id: 'c2', name: 'Catalina', color: '', status: 'active', profileId: 'P-cata' },
  ];
  const g = (id: string, members: Member[], expenses: Expense[], payments: Payment[] = []) =>
    ({ groupId: id, name: id, meId: members[0].id, members, expenses, payments });
  const e = (id: string, amount: number, payerId: string, ids: string[]): Expense =>
    ({ id, date: '2026-12-01', description: id, categoryId: 'x', amount, payerId, mode: 'equal', shares: splitEqual(amount, ids, payerId) });

  const A = g('depa', depa, [e('arriendo', 900000, 'm1', ['m1', 'c1', 'd1'])]);
  const B = g('emp', emp, [e('cowork', 240000, 'c2', ['m2', 'c2'])]);

  it('suma a la misma persona en todas las cuentas', () => {
    const people = consolidate([A, B]);
    const cata = people.find((p) => p.name === 'Catalina')!;
    expect(cata.parts.map((x) => x.net)).toEqual([300000, -120000]);
    expect(cata.total).toBe(180000);
    expect(people).toHaveLength(2);
  });
  it('quien no tiene cuenta queda aparte en su grupo', () => {
    expect(personKey('depa', depa[2])).toBe('m:depa:d1');
    expect(consolidate([A, B]).find((p) => p.name === 'Diego')!.parts).toHaveLength(1);
  });
  it('mi saldo por cuenta y el total cuadran con las personas', () => {
    expect(myNetIn(A)).toBe(600000);
    expect(myNetIn(B)).toBe(-120000);
    const total = consolidate([A, B]).reduce((t, p) => t + p.total, 0);
    expect(total).toBe(myNetIn(A) + myNetIn(B));
  });
  it('un pago en cada cuenta deja a la persona a mano en todas', () => {
    const A2 = { ...A, payments: [{ id: 'p1', date: '2026-12-02', fromId: 'c1', toId: 'm1', amount: 300000 }] };
    const B2 = { ...B, payments: [{ id: 'p2', date: '2026-12-02', fromId: 'm2', toId: 'c2', amount: 120000 }] };
    expect(consolidate([A2, B2]).find((p) => p.name === 'Catalina')!.total).toBe(0);
  });
  it('los saldos de todo el historial no se cortan por mes', () => {
    const viejo = g('depa', depa, [{ ...e('octubre', 90000, 'm1', ['m1', 'c1', 'd1']), date: '2026-10-05' }]);
    expect(myNetIn(viejo)).toBe(60000);
  });
});
