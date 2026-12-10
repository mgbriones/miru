import { describe, expect, it } from 'vitest';
import { closedAverage, lastMonths, monthlySpend } from './monthly';
import type { Expense } from './types';

const gasto = (date: string, shares: [string, number][], categoryId = 'super'): Expense => ({
  id: date + shares.map((s) => s[0]).join(''), date, description: 'x', categoryId, payerId: shares[0][0], mode: 'amounts',
  amount: shares.reduce((t, s) => t + s[1], 0), shares: shares.map(([memberId, amount]) => ({ memberId, amount })),
});

describe('gasto mes a mes', () => {
  it('muestra siempre los últimos 12 meses y el último es el mes en curso', () => {
    expect(lastMonths('2026-12-10')).toEqual(['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  });

  it('cuando el año cambia, la ventana cruza de un año al otro', () => {
    const m = lastMonths('2027-03-02');
    expect(m[0]).toBe('2026-04');
    expect(m[11]).toBe('2027-03');
    expect(m).toHaveLength(12);
  });

  it('por defecto suma solo mi parte de cada gasto, no lo que pagué', () => {
    const src = [{ groupId: 'depa', expenses: [gasto('2026-11-03', [['yo', 10000], ['ana', 10000]]), gasto('2026-12-01', [['ana', 5000], ['yo', 3000]])] }];
    const rows = monthlySpend(src, ['2026-11', '2026-12'], (_g, m) => m === 'yo');
    expect(rows.map((r) => r.total)).toEqual([10000, 3000]);
    expect(rows.map((r) => r.count)).toEqual([1, 1]);
  });

  it('con todas las personas, el mes suma el gasto total de las cuentas', () => {
    const src = [
      { groupId: 'depa', expenses: [gasto('2026-12-01', [['yo', 3000], ['ana', 5000]])] },
      { groupId: 'emp', expenses: [gasto('2026-12-04', [['yo', 2000], ['diego', 2000]], 'comida')] },
    ];
    const [dic] = monthlySpend(src, ['2026-12'], () => true);
    expect(dic.total).toBe(12000);
    expect(dic.byCategory).toEqual({ super: 8000, comida: 4000 });
  });

  it('los gastos fuera de los meses mostrados y los gastos sin parte de los elegidos no cuentan', () => {
    const src = [{ groupId: 'depa', expenses: [gasto('2025-12-01', [['yo', 9000]]), gasto('2026-12-02', [['ana', 4000]])] }];
    const [dic] = monthlySpend(src, ['2026-12'], (_g, m) => m === 'yo');
    expect(dic).toMatchObject({ total: 0, count: 0 });
  });

  it('el promedio deja fuera el mes en curso', () => {
    const rows = [100, 200, 30].map((total, i) => ({ month: String(i), total, count: 1, byCategory: {} }));
    expect(closedAverage(rows)).toBe(150);
  });

  it('los meses antes del primer gasto no bajan el promedio, pero un mes sin gastos después sí cuenta', () => {
    const rows = [0, 0, 100, 0, 200, 50].map((total, i) => ({ month: String(i), total, count: 0, byCategory: {} }));
    expect(closedAverage(rows)).toBe(100);
  });
});
