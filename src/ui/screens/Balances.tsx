import { clp, consolidate, netWith, pairwise, shareOf, type PersonBalance } from '../../core';
import type { Nav } from '../../App';
import { newId } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTag, inScope, useAccounts } from '../accounts';
import { Icon } from '../Icon';
import { BudgetCard } from '../BudgetCard';
import { Face } from '../common';
import { isDefaultRange, rangeLabel } from '../Filters';

const tone = (v: number) => (v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--muted)');
const rel = (v: number) => (v > 0 ? 'te debe ' + clp(v) : 'le debes ' + clp(-v));

/**
 * Saldos por persona, sumando todas las cuentas (o solo la filtrada). Arriba, un resumen de las fechas
 * del filtro (por defecto, desde siempre).
 * Registrar un pago anota uno en cada cuenta con saldo, por su monto exacto, así todas quedan a mano.
 */
export function Balances({ nav }: { nav: Nav }) {
  const { updateGroup, notify } = useStore();
  const { accs, byId, multi } = useAccounts();
  const scope = inScope(accs, nav.acc);
  const people = consolidate(scope.map((a) => a.view)).filter((p) => p.total !== 0);

  // Lo gastado en las fechas del filtro (por defecto, todo el historial).
  const { from, to } = nav.range;
  const inRange = (d: string) => d >= from && d <= to;
  let spent = 0;
  let mine = 0;
  let moves = 0;
  let owed = 0;
  let owe = 0;
  const byAcc: { a: (typeof scope)[number]; v: number }[] = [];
  for (const a of scope) {
    const es = a.g.expenses.filter((e) => inRange(e.date));
    const ps = a.g.payments.filter((p) => inRange(p.date));
    moves += es.length + ps.length;
    const s = es.reduce((t, e) => t + e.amount, 0);
    spent += s;
    mine += es.reduce((t, e) => t + shareOf(e.shares, a.g.meId), 0);
    if (s) byAcc.push({ a, v: s });
    // Con "Desde siempre" (por defecto) es lo pendiente; con otras fechas, solo lo de esas fechas.
    const owes = pairwise(null, es, ps);
    for (const m of a.g.members) {
      if (m.id === a.g.meId) continue;
      const v = Math.round(netWith(owes, a.g.meId, m.id));
      if (v > 0) owed += v; else owe -= v;
    }
  }
  const allTime = isDefaultRange(nav.range);

  const register = (p: PersonBalance) => {
    const parts = p.parts.filter((x) => x.net !== 0);
    for (const x of parts) {
      const a = byId.get(x.groupId);
      if (!a) continue;
      const me = a.g.meId;
      const pay = { id: newId(), date: nav.today, fromId: x.net > 0 ? x.memberId : me, toId: x.net > 0 ? me : x.memberId, amount: Math.abs(x.net) };
      updateGroup(x.groupId, (d) => ({ ...d, payments: [pay, ...d.payments] }));
    }
    const where = parts.length > 1 ? ` · se repartió en ${parts.map((x) => byId.get(x.groupId)?.g.groupName).join(' y ')}` : '';
    notify(`Pago de ${clp(Math.abs(p.total))} registrado${where}`);
  };

  return (
    <div className="stack">
    <div className="grid-2">
      <div className="stack">
        <section className="card range-summary" aria-label="Resumen de saldos">
          <div className="range-head">
            <strong>{rangeLabel(nav.range)}</strong>
            <span>{moves} {moves === 1 ? 'movimiento' : 'movimientos'}</span>
          </div>
          <div className="range-tiles">
            <div className="good"><span>Te deben</span><strong>{clp(owed)}</strong></div>
            <div className="bad"><span>Debes</span><strong>{clp(owe)}</strong></div>
            <div><span>Gastado</span><strong>{clp(spent)}</strong></div>
            <div><span>Tu parte</span><strong>{clp(mine)}</strong></div>
          </div>
          {multi && byAcc.length > 0 && (
            <div className="chips no-bar">
              {byAcc.map(({ a, v }) => <span key={a.g.groupId} className="acc-tag lg" style={{ background: a.tint, color: a.color }}>{a.g.groupName} {clp(v)}</span>)}
            </div>
          )}
        </section>
      </div>

      <section className="card" aria-label="Por persona">
        <div className="card-title">Por persona</div>
        <div className="card-sub">
          {nav.acc === 'all' && multi ? 'Un pago por persona salda todas las cuentas que comparten' : 'Pagos para quedar a mano'}
          {/* Saldar es siempre por lo pendiente total, aunque arriba se miren otras fechas. */}
          {!allTime && ' · saldo total, desde siempre'}
        </div>
        {people.map((p) => {
          const parts = p.parts.filter((x) => x.net !== 0);
          const many = parts.length > 1;
          return (
            <div key={p.key} className="settle-row">
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Face name={p.name} color={p.color} avatar={p.avatar} />
                <span className="row-main">
                  <strong>{p.total > 0 ? `${p.name} te paga` : `Le pagas a ${p.name}`}</strong>
                  <span>{many ? `Neto de ${parts.length} cuentas` : multi ? byId.get(parts[0].groupId)?.g.groupName : 'Para quedar a mano'}</span>
                </span>
                <strong style={{ color: tone(p.total), fontSize: 16, whiteSpace: 'nowrap' }}>{clp(Math.abs(p.total))}</strong>
              </div>
              {many && (
                <div className="settle-parts">
                  {parts.map((x) => <span key={x.groupId}><AccTag acc={byId.get(x.groupId)} /> {rel(x.net)}</span>)}
                </div>
              )}
              <button className="btn sm settle-btn" onClick={() => register(p)}>
                <Icon name="check" size={16} />{many ? `Registrar pago y saldar ${parts.length} cuentas` : 'Registrar pago'}
              </button>
            </div>
          );
        })}
        {!people.length && <div className="empty">Están a mano con todos.</div>}
      </section>
    </div>

    {/* Tu presupuesto del mes y en qué se va tu plata, debajo de los saldos. */}
    <div className="grid-2 cols">
      <BudgetCard today={nav.today} />
    </div>
    </div>
  );
}
