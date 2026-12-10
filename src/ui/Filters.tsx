import { dayKey, daysInMonth, monthName, parseDay, shiftMonth } from '../core';
import type { Acc, Payer } from './accounts';
import { Sheet } from './common';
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

/** Panel de filtros: cuenta; en Gastos y Saldos, fechas; en Gastos, quién pagó. */
export function FilterSheet({ accs, acc, onAcc, range, onRange, payers, payer = 'all', onPayer, today, onClose }: SheetProps) {
  // Los filtros se aplican al tocarlos. Sin fechas (Inicio), elegir la cuenta ya cierra el panel.
  const pickAcc = (id: string) => { onAcc(id); if (!range && !payers) onClose(); };
  return (
    <Sheet title={range ? 'Filtrar movimientos' : 'Filtrar por cuenta'} label="Filtros" onClose={onClose}>
      {accs.length > 1 && (
        <div className="field">Cuenta
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            <button className="chip" aria-pressed={acc === 'all'} onClick={() => pickAcc('all')}>Todas</button>
            {accs.map((a) => (
              <button key={a.g.groupId} className="chip" aria-pressed={acc === a.g.groupId} onClick={() => pickAcc(a.g.groupId)}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: acc === a.g.groupId ? '#fff' : a.color }} />{a.g.groupName}
              </button>
            ))}
          </div>
        </div>
      )}
      {range && onRange && (
        <div className="field">Fechas
          <div style={{ display: 'flex', gap: 8 }}>
            <label className="field" style={{ flex: 1, minWidth: 0, fontSize: 12 }}>Desde
              <input className="input date-input" type="date" style={{ height: 42 }} value={range.from === OPEN_FROM ? '' : range.from} max={range.to === OPEN_TO ? undefined : range.to}
                onChange={(e) => e.target.value && onRange({ from: e.target.value, to: e.target.value > range.to ? e.target.value : range.to })} />
            </label>
            <label className="field" style={{ flex: 1, minWidth: 0, fontSize: 12 }}>Hasta
              <input className="input date-input" type="date" style={{ height: 42 }} value={range.to === OPEN_TO ? '' : range.to} min={range.from === OPEN_FROM ? undefined : range.from}
                onChange={(e) => e.target.value && onRange({ from: e.target.value < range.from ? e.target.value : range.from, to: e.target.value })} />
            </label>
          </div>
          <div className="chips no-bar">
            {presets(today).map((p) => (
              <button key={p.name} className="chip" aria-pressed={range.from === p.range.from && range.to === p.range.to} onClick={() => onRange(p.range)}>{p.name}</button>
            ))}
          </div>
        </div>
      )}
      {payers && onPayer && payers.length > 1 && (
        <div className="field">Quién pagó
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            <button className="chip" aria-pressed={payer === 'all'} onClick={() => onPayer('all')}>Cualquiera</button>
            {payers.map((p) => (
              <button key={p.key} className="chip" aria-pressed={payer === p.key} onClick={() => onPayer(p.key)}>
                <span style={{ width: 10, height: 10, borderRadius: 5, background: payer === p.key ? '#fff' : p.color }} />{p.name}
              </button>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  );
}
