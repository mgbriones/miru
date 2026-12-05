import { useState } from 'react';
import { clp, daysInMonth, formatTyping, monthName, perDay, personalClose, shiftMonth, summarizeMonth, toAmount, type MonthSummary } from '../../core';
import type { Nav } from '../../App';
import { useStore } from '../../data/store';
import { CatTile, Ring } from '../common';
import { Icon } from '../Icon';

/** Presupuesto personal: solo los números de la persona que usa la app. */
export function Budget({ nav, summary }: { nav: Nav; summary: MonthSummary }) {
  const { data, update } = useStore();
  const me = data.meId;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');

  const close = personalClose(summary, me, data.budget);
  const has = data.budget > 0;
  const isEditing = editing || !has;
  const current = nav.today.slice(0, 7);
  const isCurrent = nav.month === current;
  const isFuture = nav.month > current;
  const days = daysInMonth(nav.month);
  const day = isCurrent ? Number(nav.today.slice(8, 10)) : days;
  const remaining = close.endOfMonth;

  const prev = summarizeMonth(shiftMonth(nav.month, -1), data.members, data.expenses, data.payments);
  const prevSpent = Math.round(prev.share[me] ?? 0);
  const delta = prevSpent ? Math.round(((close.spent - prevSpent) / prevSpent) * 100) : null;

  const mineByCat = Object.entries(summary.byCategory[me] ?? {}).filter(([, v]) => v > 0.5).sort((a, b) => b[1] - a[1]);
  const maxCat = mineByCat[0]?.[1] ?? 1;

  const save = () => {
    const v = toAmount(draft);
    if (!v) return setError('Escribe un monto mayor a $0.');
    update((d) => ({ ...d, budget: v }), 'Tu presupuesto quedó en ' + clp(v));
    setEditing(false);
    setDraft('');
    setError('');
  };

  const ringColor = close.pct > 100 ? 'var(--bad)' : close.pct > 85 ? '#e08a00' : 'var(--primary)';
  const perDayTxt = remaining >= 0
    ? isCurrent ? `Puedes gastar ${clp(perDay(remaining, day, days))} al día hasta fin de mes` : isFuture ? 'El mes aún no comienza' : 'Cerraste el mes dentro de tu presupuesto'
    : 'Gastaste más de lo que te asignaste';

  const flow: { label: string; value: number; sub?: string; sign?: boolean; fg?: string; strong?: boolean }[] = [
    { label: 'Tu presupuesto', value: close.budget, strong: true },
    { label: 'Pagaste de tu bolsillo', value: -close.outOfPocket, sign: true, sub: 'Incluye lo que adelantaste por otros' },
    { label: 'Tienes hoy', value: close.cashNow, strong: true },
    { label: close.owed >= 0 ? 'Te deben' : 'Debes', value: close.owed, sign: true, fg: close.owed > 0 ? 'var(--good)' : close.owed < 0 ? 'var(--bad)' : undefined, sub: close.owed > 0 ? 'Cuando te paguen' : close.owed < 0 ? 'Cuando pagues' : 'Estás a mano' },
  ];
  const fmt = (v: number, sign?: boolean) => (sign ? (v < 0 ? '−' : '+') + clp(Math.abs(v)) : clp(v));

  return (
    <div className="grid-2">
      <div className="stack">
        <section className="card pad stack" style={{ gap: 14 }} aria-label="Mi presupuesto">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>Mi presupuesto de {monthName(nav.month)}</span>
              <strong style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>{has ? clp(data.budget) : 'Sin definir'}</strong>
            </div>
            {has && !editing && (
              <button className="btn sm" onClick={() => { setEditing(true); setDraft(String(data.budget)); }}><Icon name="edit" size={14} />Editar</button>
            )}
          </div>

          {isEditing && (
            <div className="stack" style={{ gap: 10, padding: 14, borderRadius: 16, background: 'var(--bg)' }}>
              <label className="field" htmlFor="budget">¿Cuánto puedes gastar al mes? <span className="hint">Tu sueldo o lo que te asignas</span></label>
              <div className="share-row" style={{ border: '1px solid #e4e2db', borderRadius: 14, background: '#fff', padding: '0 14px', height: 52, fontSize: 20, fontWeight: 800, color: 'var(--muted)' }}>
                $<input id="budget" inputMode="numeric" value={formatTyping(draft)} onChange={(e) => { setDraft(e.target.value); setError(''); }} placeholder="1.200.000" style={{ flex: 1, minWidth: 0, border: 0, background: 'transparent', fontSize: 20, fontWeight: 800, color: 'var(--ink)' }} onKeyDown={(e) => e.key === 'Enter' && save()} />
              </div>
              {error && <div className="alert" role="alert">{error}</div>}
              <div style={{ display: 'flex', gap: 8 }}>
                {has && <button className="btn" onClick={() => { setEditing(false); setError(''); }}>Cancelar</button>}
                <button className="btn primary block" onClick={save}>Guardar presupuesto</button>
              </div>
            </div>
          )}

          {has && (
            <div className="stack" style={{ alignItems: 'center', gap: 8 }}>
              <Ring pct={close.pct} color={ringColor}>
                <text x="60" y="56" textAnchor="middle" fontSize="18" fontWeight="800" fill="#16171b">{clp(close.spent)}</text>
                <text x="60" y="71" textAnchor="middle" fontSize="8.5" fill="#6a6d73">tu parte gastada</text>
              </Ring>
              <div style={{ fontSize: 20, fontWeight: 800, color: remaining >= 0 ? 'var(--primary)' : 'var(--bad)' }}>
                {remaining >= 0 ? 'Te quedan ' + clp(remaining) : 'Te pasaste por ' + clp(-remaining)}
              </div>
              <div style={{ fontSize: 14, color: 'var(--muted)', textAlign: 'center' }}>{perDayTxt}</div>
              <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
                <div style={{ background: '#f6f5f1', borderRadius: 14, padding: 12 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Avance del mes</div>
                  <div style={{ fontSize: 16, fontWeight: 800 }}>{isCurrent ? `Día ${day} de ${days}` : isFuture ? 'Por empezar' : 'Terminado'}</div>
                </div>
                <div style={{ background: '#f6f5f1', borderRadius: 14, padding: 12 }}>
                  <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>vs {monthName(shiftMonth(nav.month, -1))}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: delta === null ? undefined : delta > 0 ? 'var(--bad)' : 'var(--good)' }}>
                    {delta === null ? '—' : (delta > 0 ? '+' : '') + delta + '%'}
                  </div>
                </div>
              </div>
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--faint)' }}><Icon name="lock" size={13} stroke={2.2} />Solo tú ves tu presupuesto</div>
        </section>

        {has && (
          <section className="card pad" aria-label="Cómo cierras el mes">
            <div style={{ fontSize: 15, fontWeight: 800 }}>Cómo cierras el mes</div>
            <div className="card-sub" style={{ paddingBottom: 8 }}>Lo que tienes hoy y lo que te queda cuando todos paguen</div>
            {flow.map((r, i) => (
              <div key={r.label} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '12px 0', borderTop: i ? '1px solid var(--line-2)' : 0 }}>
                <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.3 }}>
                  <span style={{ fontSize: 14, fontWeight: r.strong ? 800 : 600, color: r.strong ? 'var(--ink)' : '#4a4d53' }}>{r.label}</span>
                  {r.sub && <span style={{ fontSize: 12, color: 'var(--faint)' }}>{r.sub}</span>}
                </span>
                <strong style={{ fontSize: 16, color: r.fg, whiteSpace: 'nowrap' }}>{fmt(r.value, r.sign)}</strong>
              </div>
            ))}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, background: remaining >= 0 ? 'var(--good-bg)' : 'var(--bad-bg)', marginTop: 4 }}>
              <span style={{ fontSize: 15, fontWeight: 800 }}>Al cerrar el mes tendrás</span>
              <strong style={{ fontSize: 22, color: remaining >= 0 ? 'var(--good-ink)' : 'var(--bad-ink)', whiteSpace: 'nowrap' }}>{clp(remaining)}</strong>
            </div>
            <p style={{ fontSize: 12, color: 'var(--faint)', paddingTop: 8 }}>Es tu presupuesto menos tu parte de los gastos ({clp(close.spent)}).</p>
          </section>
        )}
      </div>

      <section className="card" aria-label="En qué se va tu plata">
        <div className="card-title">En qué se va tu plata</div>
        <div className="card-sub">Solo tu parte de cada gasto de {monthName(nav.month)}</div>
        {mineByCat.map(([catId, v]) => {
          const c = data.categories.find((x) => x.id === catId);
          return (
            <div className="row" key={catId}>
              <CatTile cat={c} />
              <div className="row-main" style={{ gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>{c?.name ?? 'Sin categoría'}</strong>
                  <strong style={{ fontSize: 14 }}>{clp(v)}</strong>
                </div>
                <div className="bar"><span style={{ width: `${(v / maxCat) * 100}%`, background: c?.color ?? '#5e636b' }} /></div>
                <span style={{ fontSize: 12, fontWeight: 600 }}>
                  {Math.round((v / Math.max(1, close.spent)) * 100)}% de tu gasto{has ? ` · ${Math.round((v / data.budget) * 100)}% de tu presupuesto` : ''}
                </span>
              </div>
            </div>
          );
        })}
        {!mineByCat.length && <div className="empty">Aún no tienes gastos este mes.</div>}
      </section>
    </div>
  );
}
