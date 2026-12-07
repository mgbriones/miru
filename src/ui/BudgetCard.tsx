import { useState } from 'react';
import { clp, daysInMonth, formatTyping, monthName, perDay, personalClose, shiftMonth, summarizeMonth, toAmount, type Category } from '../core';
import { useStore } from '../data/store';
import { CatTile, Ring } from './common';
import { Icon } from './Icon';

/** Tu parte del mes sumando todas tus cuentas, más lo que pagaste, te deben y en qué se fue. */
function monthTotals(groups: ReturnType<typeof useStore>['groups'], month: string) {
  let spent = 0, outOfPocket = 0, owed = 0;
  const byCat = new Map<string, { cat?: Category; v: number }>();
  for (const g of groups) {
    const s = summarizeMonth(month, g.members, g.expenses, g.payments);
    const c = personalClose(s, g.meId, 0);
    spent += c.spent;
    outOfPocket += c.outOfPocket;
    owed += c.owed;
    // Los tipos de gasto se juntan por nombre: "Supermercado" de dos cuentas suma en una sola fila.
    for (const [catId, v] of Object.entries(s.byCategory[g.meId] ?? {})) {
      const cat = g.categories.find((x) => x.id === catId);
      const key = cat?.name.toLowerCase() ?? '—';
      const prev = byCat.get(key);
      byCat.set(key, { cat: prev?.cat ?? cat, v: (prev?.v ?? 0) + v });
    }
  }
  return { spent, outOfPocket, owed, byCat: [...byCat.values()].filter((x) => x.v > 0.5).sort((a, b) => b.v - a.v) };
}

/**
 * Tu presupuesto mensual: uno solo para todas tus cuentas, comparado con tu parte de los gastos
 * de este mes en todas ellas. Solo lo ve la persona.
 */
export function BudgetCard({ today }: { today: string }) {
  const { groups, budget, setBudget } = useStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [detalle, setDetalle] = useState(false);

  const month = today.slice(0, 7);
  const days = daysInMonth(month);
  const day = Number(today.slice(8, 10));
  const now = monthTotals(groups, month);
  const prevSpent = Math.round(monthTotals(groups, shiftMonth(month, -1)).spent);
  const delta = prevSpent ? Math.round(((now.spent - prevSpent) / prevSpent) * 100) : null;
  const has = budget > 0;
  const isEditing = editing || !has;
  const remaining = budget - now.spent;
  const pct = has ? (now.spent / budget) * 100 : 0;
  const ringColor = pct > 100 ? 'var(--bad)' : pct > 85 ? '#e08a00' : 'var(--primary)';
  const multi = groups.length > 1;
  const maxCat = now.byCat[0]?.v ?? 1;

  const save = () => {
    const v = toAmount(draft);
    if (!v) return setError('Escribe un monto mayor a $0.');
    setBudget(v);
    setEditing(false);
    setDraft('');
    setError('');
  };

  const flow: { label: string; value: number; sub?: string; sign?: boolean; fg?: string; strong?: boolean }[] = [
    { label: 'Tu presupuesto', value: budget, strong: true },
    { label: 'Pagaste de tu bolsillo', value: -now.outOfPocket, sign: true, sub: 'Incluye lo que adelantaste por otros' },
    { label: 'Tienes hoy', value: budget - now.outOfPocket, strong: true },
    { label: now.owed >= 0 ? 'Te deben' : 'Debes', value: now.owed, sign: true, fg: now.owed > 0 ? 'var(--good)' : now.owed < 0 ? 'var(--bad)' : undefined, sub: now.owed > 0 ? 'Cuando te paguen' : now.owed < 0 ? 'Cuando pagues' : 'Estás a mano' },
  ];
  const fmt = (v: number, sign?: boolean) => (sign ? (v < 0 ? '−' : '+') + clp(Math.abs(v)) : clp(v));

  return (
    <>
      <section className="card pad stack" style={{ gap: 14 }} aria-label="Mi presupuesto">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.25 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>Mi presupuesto mensual</span>
            <strong style={{ fontSize: 24, fontWeight: 800, letterSpacing: '-0.02em' }}>{has ? clp(budget) : 'Sin definir'}</strong>
            {multi && <span style={{ fontSize: 12, color: 'var(--faint)' }}>Para todas tus cuentas juntas</span>}
          </div>
          {has && !editing && (
            <button className="btn sm" onClick={() => { setEditing(true); setDraft(String(budget)); }}><Icon name="edit" size={14} />Editar</button>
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
            <Ring pct={pct} color={ringColor}>
              <text x="60" y="56" textAnchor="middle" fontSize="18" fontWeight="800" fill="#16171b">{clp(now.spent)}</text>
              <text x="60" y="71" textAnchor="middle" fontSize="8.5" fill="#6a6d73">tu parte en {monthName(month)}</text>
            </Ring>
            <div style={{ fontSize: 20, fontWeight: 800, color: remaining >= 0 ? 'var(--primary)' : 'var(--bad)' }}>
              {remaining >= 0 ? 'Te quedan ' + clp(remaining) : 'Te pasaste por ' + clp(-remaining)}
            </div>
            <div style={{ fontSize: 14, color: 'var(--muted)', textAlign: 'center' }}>
              {remaining >= 0 ? `Puedes gastar ${clp(perDay(remaining, day, days))} al día hasta fin de mes` : 'Gastaste más de lo que te asignaste'}
            </div>
            <div style={{ width: '100%', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 4 }}>
              <div style={{ background: '#f6f5f1', borderRadius: 14, padding: 12 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>Avance del mes</div>
                <div style={{ fontSize: 16, fontWeight: 800 }}>Día {day} de {days}</div>
              </div>
              <div style={{ background: '#f6f5f1', borderRadius: 14, padding: 12 }}>
                <div style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>vs {monthName(shiftMonth(month, -1))}</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: delta === null ? undefined : delta > 0 ? 'var(--bad)' : 'var(--good)' }}>
                  {delta === null ? '—' : (delta > 0 ? '+' : '') + delta + '%'}
                </div>
              </div>
            </div>
            <button className="btn link" onClick={() => setDetalle((d) => !d)} aria-expanded={detalle}>{detalle ? 'Ocultar cómo cierras el mes' : 'Ver cómo cierras el mes'}</button>
            {detalle && (
              <div style={{ width: '100%' }}>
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
              </div>
            )}
          </div>
        )}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--faint)' }}><Icon name="lock" size={13} stroke={2.2} />Solo tú ves tu presupuesto</div>
      </section>

      <section className="card" aria-label="En qué se va tu plata">
        <div className="card-title">En qué se va tu plata</div>
        <div className="card-sub">Tu parte de cada gasto de {monthName(month)}{multi ? ', en todas tus cuentas' : ''}</div>
        {now.byCat.map(({ cat, v }) => (
          <div className="row" key={cat?.id ?? 'sin'}>
            <CatTile cat={cat} />
            <div className="row-main" style={{ gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{cat?.name ?? 'Sin categoría'}</strong>
                <strong style={{ fontSize: 14 }}>{clp(v)}</strong>
              </div>
              <div className="bar"><span style={{ width: `${(v / maxCat) * 100}%`, background: cat?.color ?? '#5e636b' }} /></div>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {Math.round((v / Math.max(1, now.spent)) * 100)}% de tu gasto{has ? ` · ${Math.round((v / budget) * 100)}% de tu presupuesto` : ''}
              </span>
            </div>
          </div>
        ))}
        {!now.byCat.length && <div className="empty">Aún no tienes gastos este mes.</div>}
      </section>
    </>
  );
}
