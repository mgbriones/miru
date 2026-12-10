import { dayKey, daysInMonth, monthName, parseDay, shiftMonth } from '../core';
import type { Acc, Payer } from './accounts';
import { useState, type ReactNode } from 'react';
import { Face, Sheet } from './common';
import { Icon } from './Icon';

export interface Range {
  from: string;
  to: string;
}

/** El mes de una fecha completo: del 1 al último día. */
export function monthRange(day: string): Range {
  const m = day.slice(0, 7);
  return { from: m + '-01', to: `${m}-${String(daysInMonth(m)).padStart(2, '0')}` };
}

/** Sin límite de fechas: todo el historial. */
const OPEN_FROM = '0001-01-01';
const OPEN_TO = '9999-12-31';
export const ALL_TIME: Range = { from: OPEN_FROM, to: OPEN_TO };

/** Atajos de fechas, calculados desde hoy. */
function presets(today: string): { name: string; range: Range }[] {
  const d = parseDay(today);
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  const week = new Date(d);
  week.setDate(d.getDate() - 6);
  const prev = shiftMonth(today.slice(0, 7), -1);
  return [
    { name: 'Desde siempre', range: ALL_TIME },
    { name: 'Este mes', range: monthRange(today) },
    { name: 'Esta semana', range: { from: dayKey(monday), to: today } },
    { name: 'Últimos 7 días', range: { from: dayKey(week), to: today } },
    { name: 'Mes anterior', range: monthRange(prev + '-01') },
  ];
}

const fmtDay = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Cómo se nombra un rango: "Diciembre" si es un mes completo, si no "Del 1/12 al 15/12". */
export function rangeLabel(r: Range): string {
  if (r.from === OPEN_FROM && r.to === OPEN_TO) return 'Desde siempre';
  if (r.from === OPEN_FROM) return `Hasta el ${fmtDay(r.to)}`;
  if (r.to === OPEN_TO) return `Desde el ${fmtDay(r.from)}`;
  const m = monthRange(r.from);
  if (r.from === m.from && r.to === m.to) {
    const name = monthName(r.from.slice(0, 7));
    return name[0].toUpperCase() + name.slice(1);
  }
  return r.from === r.to ? `El ${fmtDay(r.from)}` : `Del ${fmtDay(r.from)} al ${fmtDay(r.to)}`;
}

/** Por defecto se ve todo el historial. */
export function isDefaultRange(r: Range): boolean {
  return r.from === ALL_TIME.from && r.to === ALL_TIME.to;
}

/** Botón con ícono que abre los filtros; muestra cuántos hay activos. */
export function FilterButton({ count, onClick }: { count: number; onClick: () => void }) {
  return (
    <button className="icon-btn filter-btn" onClick={onClick} aria-label={count ? `Filtros (${count} activos)` : 'Filtros'}>
      <Icon name="filter" size={18} />
      {count > 0 && <span className="badge">{count}</span>}
    </button>
  );
}

interface SheetProps {
  accs: Acc[];
  acc: string;
  onAcc: (id: string) => void;
  /** En Gastos y Saldos: el rango de fechas. */
  range?: Range;
  onRange?: (r: Range) => void;
  /** Solo en Gastos: quién pagó. */
  payers?: Payer[];
  payer?: string;
  onPayer?: (key: string) => void;
  today: string;
  onClose: () => void;
}

/** Una opción de una lista: su nombre, algo a la izquierda (color, cara) y un ✓ si está elegida. */
function Option({ on, onClick, lead, children }: { on: boolean; onClick: () => void; lead?: ReactNode; children: ReactNode }) {
  return (
    <button type="button" className="filter-option" aria-pressed={on} onClick={onClick}>
      {lead}
      <span style={{ flex: 1 }}>{children}</span>
      {on && <Icon name="check" size={16} stroke={2.6} />}
    </button>
  );
}

/**
 * Panel de filtros: cada filtro es una fila con lo elegido que se abre al tocarla (una a la vez).
 * Cuenta siempre; fechas en Gastos y Saldos; quién pagó solo en Gastos. Todo se aplica al tocarlo.
 */
export function FilterSheet({ accs, acc, onAcc, range, onRange, payers, payer = 'all', onPayer, today, onClose }: SheetProps) {
  const [open, setOpen] = useState<'cuenta' | 'fechas' | 'pago' | null>(null);
  const [custom, setCustom] = useState(false);
  const toggle = (k: 'cuenta' | 'fechas' | 'pago') => setOpen((o) => (o === k ? null : k));
  const onlyAccount = !range && !payers;
  // Sin fechas ni pagador (Inicio), elegir la cuenta ya cierra el panel; si no, cierra solo esa fila.
  const pickAcc = (id: string) => { onAcc(id); if (onlyAccount) onClose(); else setOpen(null); };
  const accName = acc === 'all' ? 'Todas las cuentas' : accs.find((a) => a.g.groupId === acc)?.g.groupName ?? 'Todas las cuentas';
  const ps = range ? presets(today) : [];
  const preset = range ? ps.find((p) => p.range.from === range.from && p.range.to === range.to) : undefined;
  const payerName = payer === 'all' ? 'Cualquiera' : payers?.find((p) => p.key === payer)?.name ?? 'Cualquiera';
  const dot = (color: string) => <span className="filter-dot" style={{ background: color }} />;

  return (
    <Sheet title={onlyAccount ? 'Filtrar por cuenta' : 'Filtrar movimientos'} label="Filtros" onClose={onClose}>
      <div className="filter-list">
        {accs.length > 1 && (
          <div className="filter-group">
            <button type="button" className="filter-row" aria-expanded={open === 'cuenta' || onlyAccount} onClick={() => !onlyAccount && toggle('cuenta')}>
              <span className="row-main"><span>Cuenta</span><strong>{accName}</strong></span>
              {!onlyAccount && <Icon name={open === 'cuenta' ? 'up' : 'down'} size={18} />}
            </button>
            {(open === 'cuenta' || onlyAccount) && (
              <div className="filter-options">
                <Option on={acc === 'all'} onClick={() => pickAcc('all')}>Todas las cuentas</Option>
                {accs.map((a) => (
                  <Option key={a.g.groupId} on={acc === a.g.groupId} onClick={() => pickAcc(a.g.groupId)} lead={dot(a.color)}>{a.g.groupName}</Option>
                ))}
              </div>
            )}
          </div>
        )}

        {range && onRange && (
          <div className="filter-group">
            <button type="button" className="filter-row" aria-expanded={open === 'fechas'} onClick={() => toggle('fechas')}>
              <span className="row-main"><span>Fechas</span><strong>{rangeLabel(range)}</strong></span>
              <Icon name={open === 'fechas' ? 'up' : 'down'} size={18} />
            </button>
            {open === 'fechas' && (
              <div className="filter-options">
                {ps.map((p) => (
                  <Option key={p.name} on={!custom && preset?.name === p.name} onClick={() => { onRange(p.range); setCustom(false); setOpen(null); }}>{p.name}</Option>
                ))}
                <Option on={custom || !preset} onClick={() => setCustom(true)}>Elegir fechas</Option>
                {(custom || !preset) && (
                  <div style={{ display: 'flex', gap: 8, padding: '4px 4px 8px' }}>
                    <label className="field" style={{ flex: 1, fontSize: 12 }}>Desde
                      <input className="input" type="date" style={{ height: 42 }} value={range.from === OPEN_FROM ? '' : range.from} max={range.to === OPEN_TO ? undefined : range.to}
                        onChange={(e) => e.target.value && onRange({ from: e.target.value, to: e.target.value > range.to ? e.target.value : range.to })} />
                    </label>
                    <label className="field" style={{ flex: 1, fontSize: 12 }}>Hasta
                      <input className="input" type="date" style={{ height: 42 }} value={range.to === OPEN_TO ? '' : range.to} min={range.from === OPEN_FROM ? undefined : range.from}
                        onChange={(e) => e.target.value && onRange({ from: e.target.value < range.from ? e.target.value : range.from, to: e.target.value })} />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {payers && onPayer && (
          <div className="filter-group">
            <button type="button" className="filter-row" aria-expanded={open === 'pago'} onClick={() => toggle('pago')}>
              <span className="row-main"><span>Quién pagó</span><strong>{payerName}</strong></span>
              <Icon name={open === 'pago' ? 'up' : 'down'} size={18} />
            </button>
            {open === 'pago' && (
              <div className="filter-options">
                <Option on={payer === 'all'} onClick={() => { onPayer('all'); setOpen(null); }}>Cualquiera</Option>
                {payers.map((p) => (
                  <Option key={p.key} on={payer === p.key} onClick={() => { onPayer(p.key); setOpen(null); }} lead={<Face name={p.name} color={p.color} avatar={p.avatar} size="sm" />}>{p.name}</Option>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  );
}
