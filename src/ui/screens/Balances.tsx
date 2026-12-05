import { clp, daysInMonth, monthName, settlePlan, type MonthSummary } from '../../core';
import type { Nav } from '../../App';
import { newId } from '../../data/appData';
import { useStore } from '../../data/store';
import { Avatar, useNames } from '../common';
import { Icon } from '../Icon';

export function Balances({ nav, summary }: { nav: Nav; summary: MonthSummary }) {
  const { data, update } = useStore();
  const { name, byId, me } = useNames();
  const plan = settlePlan(summary.net);
  const people = data.members.filter((m) => m.status === 'active' || Math.round(summary.net[m.id] ?? 0) !== 0);

  const register = (fromId: string, toId: string, amount: number) => {
    // Un pago se anota hoy si es el mes actual; si no, el último día del mes que se está viendo.
    const date = nav.today.slice(0, 7) === nav.month ? nav.today : `${nav.month}-${String(daysInMonth(nav.month)).padStart(2, '0')}`;
    update(
      (d) => ({ ...d, payments: [{ id: newId(), date, fromId, toId, amount }, ...d.payments] }),
      `Pago registrado: ${name(fromId)} → ${name(toId)}`,
      true,
    );
  };

  return (
    <div className="grid-2">
      <section className="card" aria-label="Pagos para quedar a mano">
        <div className="card-title">Pagos para quedar a mano</div>
        <div className="card-sub">La menor cantidad de transferencias posible en {monthName(nav.month)}</div>
        {plan.map((t) => (
          <div className="row" key={t.fromId + t.toId}>
            <Avatar member={byId.get(t.fromId)} size="sm" />
            <Icon name="right" size={16} className="muted" />
            <Avatar member={byId.get(t.toId)} size="sm" />
            <span className="row-main">
              <strong>{name(t.fromId)} → {t.toId === me ? 'ti' : name(t.toId)}</strong>
              <span>{clp(t.amount)}</span>
            </span>
            <button className="btn sm" onClick={() => register(t.fromId, t.toId, t.amount)}><Icon name="check" size={16} />Registrar</button>
          </div>
        ))}
        {!plan.length && <div className="empty">Todos están a mano este mes.</div>}
      </section>

      <section className="card" aria-label="Saldo de cada uno">
        <div className="card-title">Saldo de cada uno</div>
        <div className="card-sub">Lo que pagó menos lo que le toca. Positivo: le deben; negativo: debe.</div>
        {people.map((m) => {
          const v = Math.round(summary.net[m.id] ?? 0);
          return (
            <div className="row" key={m.id}>
              <Avatar member={m} />
              <span className="row-main">
                <strong>{name(m.id)}</strong>
                <span>Pagó {clp(summary.paid[m.id] ?? 0)} · le toca {clp(summary.share[m.id] ?? 0)}</span>
              </span>
              <span className="row-end">
                <strong style={{ color: v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--muted)' }}>{v > 0 ? '+' : ''}{clp(v)}</strong>
                <span style={{ color: 'var(--muted)', fontWeight: 600 }}>{v > 0 ? 'le deben' : v < 0 ? 'debe' : 'a mano'}</span>
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
