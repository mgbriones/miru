import { dayKey, daysInMonth, monthName, parseDay } from '../core';
import type { Acc, Payer } from './accounts';
import { useState } from 'react';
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
  /** Cuántos movimientos coinciden con lo elegido (se muestra abajo). */
  results?: number;
  today: string;
  onClose: () => void;
}

type DateChoice = 'siempre' | 'mes' | 'semana' | 'elegir';

/** Los tres atajos del selector de fechas; cualquier otro rango es "Elegir". */
function dateChoices(today: string): Record<Exclude<DateChoice, 'elegir'>, Range> {
  const d = parseDay(today);
  const monday = new Date(d);
  monday.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return { siempre: ALL_TIME, mes: monthRange(today), semana: { from: dayKey(monday), to: today } };
}

/**
 * Panel de filtros: cuentas como tarjetas de color, fechas en un selector (con Desde y Hasta al elegir)
 * y quién pagó como caras. Todo se aplica al tocarlo; abajo se ve cuántos movimientos coinciden.
 */
export function FilterSheet({ accs, acc, onAcc, range, onRange, payers, payer = 'all', onPayer, results, today, onClose }: SheetProps) {
  const choices = dateChoices(today);
  const current: DateChoice = !range ? 'siempre'
    : (Object.keys(choices) as Exclude<DateChoice, 'elegir'>[]).find((k) => choices[k].from === range.from && choices[k].to === range.to) ?? 'elegir';
  const [custom, setCustom] = useState(current === 'elegir');
  const shown: DateChoice = custom ? 'elegir' : current;
  const onlyAccount = !range && !payers;
  const pickAcc = (id: string) => { onAcc(id); if (onlyAccount) onClose(); };
  const active = acc !== 'all' || (range && !isDefaultRange(range)) || (payers && payer !== 'all');
  const clear = () => { onAcc('all'); onRange?.(ALL_TIME); onPayer?.('all'); setCustom(false); };
  const pickDate = (c: DateChoice) => {
    if (!onRange) return;
    if (c === 'elegir') {
      setCustom(true);
      // Desde siempre no tiene fechas que mostrar: se parte con este mes para tener algo que ajustar.
      if (range && isDefaultRange(range)) onRange(choices.mes);
      return;
    }
    setCustom(false);
    onRange(choices[c]);
  };
  const tiles = [{ id: 'all', name: 'Todas', color: '#c9c7c0', tint: '#ffffff' }, ...accs.map((a) => ({ id: a.g.groupId, name: a.g.groupName, color: a.color, tint: a.tint }))];

  return (
    <Sheet title={onlyAccount ? 'Filtrar por cuenta' : 'Filtrar movimientos'} label="Filtros" onClose={onClose}>
      {active && !onlyAccount && (
        <button className="btn link fs-clear" onClick={clear}>Quitar filtros</button>
      )}

      {accs.length > 1 && (
        <div className="fs-section">
          <span className="fs-label">Cuenta</span>
          <div className="acc-tiles">
            {tiles.map((t) => {
              const on = acc === t.id;
              return (
                <button key={t.id} type="button" className="acc-tile" aria-pressed={on} onClick={() => pickAcc(t.id)}
                  style={{ borderColor: on ? (t.id === 'all' ? 'var(--primary)' : t.color) : undefined, background: on ? t.tint : undefined }}>
                  <span className="filter-dot" style={{ background: t.color }} />
                  <span className="acc-tile-name">{t.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {range && onRange && (
        <div className="fs-section">
          <span className="fs-label">Fechas</span>
          <div className="seg small seg-4" role="group" aria-label="Fechas">
            {([['siempre', 'Siempre'], ['mes', 'Mes'], ['semana', 'Semana'], ['elegir', 'Elegir']] as [DateChoice, string][]).map(([c, label]) => (
              <button key={c} aria-pressed={shown === c} onClick={() => pickDate(c)}>{label}</button>
            ))}
          </div>
          {shown === 'elegir' && (
            <div className="fs-dates">
              <label className="field" style={{ minWidth: 0, fontSize: 12 }}>Desde
                <input className="input date-input" type="date" style={{ height: 44 }} value={range.from === OPEN_FROM ? '' : range.from} max={range.to === OPEN_TO ? undefined : range.to}
                  onChange={(e) => e.target.value && onRange({ from: e.target.value, to: e.target.value > range.to ? e.target.value : range.to })} />
              </label>
              <label className="field" style={{ minWidth: 0, fontSize: 12 }}>Hasta
                <input className="input date-input" type="date" style={{ height: 44 }} value={range.to === OPEN_TO ? '' : range.to} min={range.from === OPEN_FROM ? undefined : range.from}
                  onChange={(e) => e.target.value && onRange({ from: e.target.value < range.from ? e.target.value : range.from, to: e.target.value })} />
              </label>
            </div>
          )}
        </div>
      )}

      {payers && onPayer && payers.length > 1 && (
        <div className="fs-section">
          <span className="fs-label">Quién pagó</span>
          <div className="face-picks">
            <button type="button" className="face-pick" aria-pressed={payer === 'all'} onClick={() => onPayer('all')}>
              <span className="face-all"><Icon name="person" size={20} stroke={2.2} /></span>Todos
            </button>
            {payers.map((p) => (
              <button key={p.key} type="button" className="face-pick" aria-pressed={payer === p.key} onClick={() => onPayer(p.key)}
                style={{ opacity: payer === 'all' || payer === p.key ? 1 : 0.5 }}>
                <Face name={p.name} color={p.color} avatar={p.avatar} size="lg" />{p.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {results !== undefined && !onlyAccount && (
        <div className="fs-result" role="status">{results ? `${results} ${results === 1 ? 'movimiento coincide' : 'movimientos coinciden'}` : 'Nada coincide con estos filtros'}</div>
      )}
    </Sheet>
  );
}
