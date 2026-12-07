import { describe, expect, it } from 'vitest';
import { itemLine, mergeReads, readReceipt, receiptLines } from './receipt';
import { parseQuickAdd } from './quickAdd';
import type { Category } from './types';

const HOY = '2026-12-07';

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

// Captura de una app del banco, tal como la lee el OCR: hora del teléfono, restos del ícono a la izquierda
// ("| 3", "[e", "au."), intermediarios ("Payu *", "Dp*") y una fecha cortada abajo.
const CARTOLA_1 = `09:40 11 56 E
€ Mis Tarjetas de Crédito
| 3 Payu *Uber Tr -$3.100
Sábado 21 de Noviembre 2026
| 3 Tuu*almacen Rosa -$950
| [e Payu *Uber Tr -$4.500
Viernes 20 de Noviembre 2026
au. Dp*Falabella.com -$25.990
| 3 Pago Recibido Gracias $120.000
| ES C. Verde Edif. -$12.300
Hinac TA de Nnviambra 2N26`;
// La captura siguiente repite el último gasto de la anterior.
const CARTOLA_2 = `09:41 11 56 E
Viernes 20 de Noviembre 2026
| ES C. Verde Edif. -$12.300
Jueves 19 de Noviembre 2026
| 3 Estacion Central 5 -$6.000
| 3 Estacion Central 5 -$6.000
| 9 Payu *Uber Eats -$15.400`;

describe('leer boletas desde el texto de una foto', () => {
  it('toma los productos y descarta totales, impuestos, pago y datos de la boleta', () => {
    const r = readReceipt(BOLETA, HOY);
    expect(r.items.map(({ description, amount }) => ({ description, amount }))).toEqual([
      { description: 'LECHE ENTERA 1L', amount: 1290 },
      { description: 'PAN MARRAQUETA', amount: 2150 },
      { description: 'DETERGENTE OMO 3L', amount: 8990 },
    ]);
    expect(r.total).toBe(12430);
    expect(r.store).toBe('SUPERMERCADO LIDER');
  });

  it('con "solo el total" deja una línea con el local y el total', () => {
    expect(receiptLines(readReceipt(BOLETA, HOY), true, 'Boleta')).toEqual(['07/12/2026 SUPERMERCADO LIDER $12430']);
  });

  it('sin total, usa la suma de los productos', () => {
    expect(receiptLines(readReceipt('Feria\npaltas 3.000\ntomates 1.500', HOY), true, 'Boleta')).toEqual(['Feria $4500']);
  });

  it('lee listas escritas a mano y arregla O por 0 en los montos', () => {
    const r = readReceipt('uber 6.5OO\nbencina 30,000\npizza 18000', HOY);
    expect(r.items.map((i) => i.amount)).toEqual([6500, 30000, 18000]);
  });

  it('un texto sin montos no da gastos', () => {
    expect(readReceipt('hola\nmundo', HOY).items).toEqual([]);
  });
});

describe('leer capturas del banco', () => {
  const r = readReceipt(CARTOLA_1, HOY);

  it('los "-$" son cargos: no se descartan como descuentos', () => {
    expect(r.items.map((i) => i.amount)).toEqual([3100, 950, 4500, 25990, 12300]);
  });

  it('el año de los encabezados, la hora del teléfono y los abonos no son gastos', () => {
    expect(r.items.some((i) => i.amount === 2026 || i.amount === 120000 || i.amount === 940)).toBe(false);
  });

  it('cada gasto toma la fecha de su encabezado; el que quedó cortado arriba va sin fecha', () => {
    expect(r.items.map((i) => i.date)).toEqual([undefined, '2026-11-21', '2026-11-21', '2026-11-20', '2026-11-20']);
  });

  it('limpia el nombre: restos del ícono, intermediarios de pago y nombres cortados', () => {
    expect(r.items.map((i) => i.description)).toEqual(['Uber', 'Almacen Rosa', 'Uber', 'Falabella.com', 'C. Verde Edif']);
  });

  it('una fecha de diciembre leída en diciembre es de este año; sin año, nunca queda en el futuro', () => {
    expect(readReceipt('5 de enero\n| 3 Uber -$2.000\n| 3 Uber -$3.000', HOY).items[0].date).toBe('2026-01-05');
    expect(readReceipt('28/12\n| 3 Uber -$2.000\n| 3 Uber -$3.000', HOY).items[0].date).toBe('2025-12-28');
  });
});

describe('varias fotos', () => {
  it('no cuenta dos veces lo que aparece en el borde de dos capturas, pero sí los cargos repetidos de verdad', () => {
    const all = mergeReads([readReceipt(CARTOLA_1, HOY), readReceipt(CARTOLA_2, HOY)]);
    expect(all.filter((i) => i.description === 'C. Verde Edif')).toHaveLength(1);
    expect(all.filter((i) => i.description === 'Estacion Central 5')).toHaveLength(2);
    expect(all).toHaveLength(8);
  });

  it('las líneas para Varios gastos llevan su fecha, y Varios gastos la entiende', () => {
    const cats: Category[] = [
      { id: 't', name: 'Transporte', short: 'Transporte', icon: 'transporte', color: '', tint: '' },
      { id: 's', name: 'Salidas', short: 'Salidas', icon: 'salidas', color: '', tint: '' },
      { id: 'o', name: 'Otros', short: 'Otros', icon: 'otros', color: '', tint: '' },
    ];
    const line = itemLine({ description: 'Uber Eats', amount: 15400, date: '2026-11-19' }, 'Gasto');
    expect(line).toBe('19/11/2026 Uber Eats $15400');
    const q = parseQuickAdd(line, [], cats, 'me', HOY).items[0];
    expect(q).toMatchObject({ description: 'Uber Eats', amount: 15400, date: '2026-11-19', categoryId: 's' });
  });

  it('quita palabras que en Varios gastos cambian con quién se divide', () => {
    expect(itemLine({ description: 'Jugo para niños', amount: 990 }, 'Gasto')).toBe('Jugo niños $990');
  });
});
