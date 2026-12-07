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

// Captura de otra app de gastos compartidos (modo oscuro), como la lee el OCR: el nombre arriba, el monto
// junto a "Pagado por …" y a veces el "Pagado por" en la línea siguiente.
const APP_GASTOS = `ayer
Helado
L Pagado por Ana Prueba (yo) $4.500
=-/ Supermercado
*—* Pagado por Beto $36.000
-- Sushi + bebidas $52.300
Pagado por Ana Prueba (yo) -
03-12-2026
Cafe en grano
E Pagado por Beto $18.000`;

describe('leer capturas de apps de gastos', () => {
  const r = readReceipt(APP_GASTOS, HOY);

  it('el nombre viene de la línea de arriba cuando la del monto solo dice quién pagó', () => {
    expect(r.items.map((i) => [i.description, i.amount])).toEqual([
      ['Helado', 4500], ['Supermercado', 36000], ['Sushi + bebidas', 52300], ['Cafe en grano', 18000],
    ]);
  });

  it('"Pagado por" dice quién pagó; "(yo)" es la persona que usa la app', () => {
    expect(r.items.map((i) => i.payer)).toEqual(['yo', 'Beto', 'yo', 'Beto']);
  });

  it('"ayer" y "03-12-2026" son fechas', () => {
    expect(r.items.map((i) => i.date)).toEqual(['2026-12-06', '2026-12-06', '2026-12-06', '2026-12-03']);
  });

  it('Varios gastos entiende "pagó X": con alguien de la cuenta lo usa, si no avisa', () => {
    const members = [{ id: 'b', name: 'Beto', color: '', status: 'active' as const }];
    const cats: Category[] = [{ id: 'o', name: 'Otros', short: 'Otros', icon: 'otros', color: '', tint: '' }];
    const lines = r.items.map((it) => itemLine(it, 'Gasto')).join('\n');
    const q = parseQuickAdd(lines + '\nCine $8000 pagó Carla', members, cats, 'me', HOY).items;
    expect(q.map((i) => i.payerId)).toEqual(['me', 'b', 'me', 'b', undefined]);
    expect(q[4].payerUnknown).toBe('Carla');
    expect(q[0]).toMatchObject({ description: 'Helado', amount: 4500, date: '2026-12-06' });
  });

  it('"pago" sin tilde dentro del nombre no se confunde con quién pagó', () => {
    const q = parseQuickAdd('Pago luz 30.000', [], [{ id: 'o', name: 'Otros', short: 'Otros', icon: 'otros', color: '', tint: '' }], 'me', HOY).items[0];
    expect(q.payerId).toBeUndefined();
    expect(q.description).toBe('Pago luz');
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
