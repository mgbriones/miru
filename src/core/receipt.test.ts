import { describe, expect, it } from 'vitest';
import { readReceipt, receiptLines } from './receipt';

const BOLETA = `SUPERMERCADO LIDER
RUT 76.042.014-K
BOLETA ELECTRONICA N 123456
FECHA 07/12/2026 HORA 18:32
LECHE ENTERA 1L 1.290
PAN MARRAQUETA 2.150
2 X 1.490
DETERGENTE OMO 3L 8.990
DCTO OMO 1.000-
SUBTOTAL 13.430
IVA 2.144
TOTAL 12.430
EFECTIVO 15.000
VUELTO 2.570`;

describe('leer boletas desde el texto de una foto', () => {
  it('toma los productos y descarta totales, impuestos, pago y datos de la boleta', () => {
    const r = readReceipt(BOLETA);
    expect(r.items).toEqual([
      { description: 'LECHE ENTERA 1L', amount: 1290 },
      { description: 'PAN MARRAQUETA', amount: 2150 },
      { description: 'DETERGENTE OMO 3L', amount: 8990 },
    ]);
    expect(r.total).toBe(12430);
    expect(r.store).toBe('SUPERMERCADO LIDER');
  });

  it('con "solo el total" deja una línea con el local y el total', () => {
    expect(receiptLines(readReceipt(BOLETA), true, 'Boleta')).toEqual(['SUPERMERCADO LIDER $12430']);
  });

  it('sin total, usa la suma de los productos', () => {
    expect(receiptLines(readReceipt('Feria\npaltas 3.000\ntomates 1.500'), true, 'Boleta')).toEqual(['Feria $4500']);
  });

  it('lee listas escritas a mano y arregla O por 0 en los montos', () => {
    const r = readReceipt('uber 6.5OO\nbencina 30,000\npizza 18000');
    expect(r.items.map((i) => i.amount)).toEqual([6500, 30000, 18000]);
  });

  it('quita palabras que en Varios gastos cambian con quién se divide', () => {
    expect(receiptLines({ store: null, total: null, items: [{ description: 'Jugo para niños', amount: 990 }] }, false, 'Boleta'))
      .toEqual(['Jugo niños $990']);
  });

  it('un texto sin montos no da gastos', () => {
    expect(readReceipt('hola\nmundo').items).toEqual([]);
  });
});
