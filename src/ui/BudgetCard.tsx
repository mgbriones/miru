import { useState } from 'react';
import { clp, closedAverage, daysInMonth, formatTyping, lastMonths, monthName, monthlySpend, perDay, summarizeMonth, toAmount, type Category } from '../core';
import { useStore } from '../data/store';
import { CatTile } from './common';
import { Icon } from './Icon';

/** El mes sumando todas tus cuentas: lo que gastaron en total, tu parte y en qué se fue tu parte. */
function monthTotals(groups: ReturnType<typeof useStore>['groups'], month: string) {
  let total = 0, mine = 0;
  const byCat = new Map<string, { cat?: Category; v: number }>();
  for (const g of groups) {
    const s = summarizeMonth(month, g.members, g.expenses, g.payments);
    total += s.total;
    mine += Math.round(s.share[g.meId] ?? 0);
    // Los tipos de gasto se juntan por nombre: "Supermercado" de dos cuentas suma en una sola fila.
    for (const [catId, v] of Object.entries(s.byCategory[g.meId] ?? {})) {
      const cat = g.categories.find((x) => x.id === catId);
      const key = cat?.name.toLowerCase() ?? '—';
      const prev = byCat.get(key);
      byCat.set(key, { cat: prev?.cat ?? cat, v: (prev?.v ?? 0) + v });
    }
  }
  return { total, mine, byCat: [...byCat.values()].filter((x) => x.v > 0.5).sort((a, b) => b.v - a.v) };
}

/**
 * Tu mes: lo que gastaron en total, tu parte y tu presupuesto (uno solo para todas tus cuentas, que solo
 * ves tú). El presupuesto se cambia con el lápiz junto al monto. "En qué se va tu plata" va plegado.
 */
export function TuMes({ today, onMonthly }: { today: string; onMonthly?: () => void }) {
  const { groups, budget, setBudget } = useStore();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [cats, setCats] = useState(false);

  const month = today.slice(0, 7);
  const days = daysInMonth(month);
  const day = Number(today.slice(8, 10));
  const now = monthTotals(groups, month);
  const has = budget > 0;
  const left = budget - now.mine;
  const pct = has ? Math.round((now.mine / budget) * 100) : 0;
  const barColor = pct > 100 ? 'var(--bad)' : pct > 85 ? '#e08a00' : 'var(--primary)';
  const monthTitle = monthName(month)[0].toUpperCase() + monthName(month).slice(1);
  const maxCat = now.byCat[0]?.v ?? 1;
  // Adelanto de "Mes a mes": tu parte en los últimos 6 meses y el promedio de los 12.
  const year = monthlySpend(groups.map((g) => ({ groupId: g.groupId, expenses: g.expenses })), lastMonths(today), (gid, m) => groups.find((g) => g.groupId === gid)?.meId === m);
  const spark = year.slice(-6);
  const sparkMax = Math.max(1, ...spark.map((r) => r.total));

  const open = () => { setEditing(true); setDraft(has ? String(budget) : ''); setError(''); };
  const save = () => {
    const v = toAmount(draft);
    if (!v) return setError('Escribe un monto mayor a $0.');
    setBudget(v);
    setEditing(false);
  };

  return (
    <section className="card pad tu-mes" aria-label="Tu mes">
      <div className="tu-mes-head">
        <h2>Tu mes · {monthTitle}</h2>
        <span>Día {day} de {days}</span>
      </div>
      <div className="tu-mes-tiles">
        <div><span>Gastaron en total</span><strong>{clp(now.total)}</strong></div>
        <div><span>Tu parte</span><strong>{clp(now.mine)}</strong></div>
      </div>

      {editing ? (
        <div className="budget-box">
          <label className="field" htmlFor="budget">¿Cuánto puedes gastar al mes? <span className="hint">Uno solo para todas tus cuentas. Solo tú lo ves.</span></label>
          <span className="money-big">$<input id="budget" inputMode="numeric" autoFocus value={formatTyping(draft)} onChange={(e) => { setDraft(e.target.value); setError(''); }} placeholder="1.200.000" onKeyDown={(e) => e.key === 'Enter' && save()} /></span>
          {error && <div className="alert" role="alert">{error}</div>}
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => setEditing(false)}>Cancelar</button>
            <button className="btn primary block" onClick={save}>Guardar presupuesto</button>
          </div>
        </div>
      ) : has ? (
        <div className="budget-box">
          <span className="budget-label">Presupuesto del mes</span>
          <div className="budget-left" style={{ color: left >= 0 ? 'var(--good-ink)' : 'var(--bad-ink)' }}>
            <strong>{clp(Math.abs(left))}</strong><span>{left >= 0 ? 'te quedan' : 'te pasaste'}</span>
          </div>
          <div className="budget-of">
            de {clp(budget)}
            <button type="button" className="budget-edit" onClick={open} aria-label="Editar presupuesto"><Icon name="edit" size={15} stroke={2.2} /></button>
          </div>
          <div className="bar budget-bar"><span style={{ width: `${Math.min(100, pct)}%`, background: barColor }} /></div>
          <div className="budget-foot">
            <span>Llevas {clp(now.mine)} · {pct}%</span>
            <span>{left >= 0 ? `${clp(perDay(left, day, days))} al día` : 'Sobre el presupuesto'}</span>
          </div>
        </div>
      ) : (
        <button className="btn block" onClick={open}><Icon name="plus" size={18} />Define tu presupuesto del mes</button>
      )}

      {onMonthly && (
        <button type="button" className="month-link" onClick={onMonthly}>
          <span className="month-link-bars" aria-hidden="true">
            {spark.map((r) => <span key={r.month} style={{ height: Math.max(4, Math.round((r.total / sparkMax) * 34)) }} />)}
          </span>
          <span className="month-link-txt">
            <strong>Mes a mes</strong>
            <span>Promedio {clp(closedAverage(year))} · últimos 12 meses</span>
          </span>
          <Icon name="right" size={18} stroke={2.6} />
        </button>
      )}

      <button type="button" className="tu-mes-toggle" onClick={() => setCats((c) => !c)} aria-expanded={cats}>
        En qué se va tu plata<Icon name={cats ? 'up' : 'down'} size={16} stroke={2.6} />
      </button>
      {cats && (
        <div className="tu-mes-cats">
          {now.byCat.map(({ cat, v }) => (
            <div className="row" key={cat?.id ?? 'sin'}>
              <CatTile cat={cat} size={36} />
              <div className="row-main" style={{ gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 14 }}>{cat?.name ?? 'Sin categoría'}</strong>
                  <strong style={{ fontSize: 14 }}>{clp(v)}</strong>
                </div>
                <div className="bar"><span style={{ width: `${(v / maxCat) * 100}%`, background: cat?.color ?? '#5e636b' }} /></div>
              </div>
            </div>
          ))}
          {!now.byCat.length && <div className="empty">Aún no tienes gastos este mes.</div>}
        </div>
      )}
    </section>
  );
}
