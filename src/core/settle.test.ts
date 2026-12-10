import { describe, expect, it } from 'vitest';
import { settlement } from './accounts';

const flujo = (ps: ReturnType<typeof settlement>) => ps.reduce((t, p) => t + (p.toMe ? p.amount : -p.amount), 0);

describe('anotar un pago con alguien en varias cuentas', () => {
  it('con una sola cuenta, pagar todo anota un pago por el total', () => {
    expect(settlement([{ groupId: 'g', memberId: 'a', net: 44850 }], 44850)).toEqual([{ groupId: 'g', memberId: 'a', amount: 44850, toMe: true }]);
  });

  it('un pago parcial deja pendiente el resto', () => {
    expect(settlement([{ groupId: 'g', memberId: 'a', net: 44850 }], 20000)).toEqual([{ groupId: 'g', memberId: 'a', amount: 20000, toMe: true }]);
  });

  it('cuando le debo, el pago va de mí hacia la persona', () => {
    expect(settlement([{ groupId: 'g', memberId: 'd', net: -12300 }], 12300)).toEqual([{ groupId: 'g', memberId: 'd', amount: 12300, toMe: false }]);
  });

  it('con saldos al revés en dos cuentas, pagar todo deja ambas a mano y la plata que se movió es el neto', () => {
    const ps = settlement([{ groupId: 'depa', memberId: 'c1', net: 15000 }, { groupId: 'emp', memberId: 'c2', net: -6800 }], 8200);
    expect(ps).toEqual([
      { groupId: 'emp', memberId: 'c2', amount: 6800, toMe: false },
      { groupId: 'depa', memberId: 'c1', amount: 15000, toMe: true },
    ]);
    expect(flujo(ps)).toBe(8200);
  });

  it('un pago parcial con saldos al revés compensa la otra cuenta y abona el resto', () => {
    const ps = settlement([{ groupId: 'depa', memberId: 'c1', net: 15000 }, { groupId: 'emp', memberId: 'c2', net: -6800 }], 5000);
    expect(flujo(ps)).toBe(5000);
    expect(ps.find((p) => p.groupId === 'depa')?.amount).toBe(11800);
  });

  it('nunca anota más de lo que se debe', () => {
    expect(flujo(settlement([{ groupId: 'g', memberId: 'a', net: 1000 }], 5000))).toBe(1000);
  });

  it('con varias cuentas en el mismo sentido, abona primero la de mayor saldo', () => {
    const ps = settlement([{ groupId: 'a', memberId: 'x', net: 3000 }, { groupId: 'b', memberId: 'y', net: 9000 }], 10000);
    expect(ps).toEqual([{ groupId: 'b', memberId: 'y', amount: 9000, toMe: true }, { groupId: 'a', memberId: 'x', amount: 1000, toMe: true }]);
  });
});
