import { useState } from 'react';
import { clp, consolidate, myNetIn, summarizeMonth } from '../../core';
import type { Nav } from '../../App';
import { AccTag, AccTile, inScope, useAccounts } from '../accounts';
import { Icon } from '../Icon';
import { ExpenseRow } from './Expenses';

const tone = (v: number) => (v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--muted)');
const rel = (v: number) => (v > 0 ? 'te debe ' + clp(v) : v < 0 ? 'le debes ' + clp(-v) : 'a mano');

/**
 * Inicio: tus saldos sumando todas las cuentas (o solo la filtrada).
 * Los saldos son de todo el historial (una deuda no se borra al cambiar de mes); lo gastado es de este mes.
 */
export function Home({ nav }: { nav: Nav }) {
  const { accs, byId, multi } = useAccounts();
  const scope = inScope(accs, nav.acc);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const month = nav.today.slice(0, 7);

  const nets = scope.map((a) => ({ a, v: myNetIn(a.view) }));
  const total = nets.reduce((t, x) => t + x.v, 0);
  const sums = scope.map((a) => ({ a, s: summarizeMonth(month, a.g.members, a.g.expenses, a.g.payments) }));
  const spent = sums.reduce((t, x) => t + x.s.total, 0);
  const mine = sums.reduce((t, x) => t + (x.s.share[x.a.g.meId] ?? 0), 0);
  const people = consolidate(scope.map((a) => a.view)).filter((p) => p.total !== 0 || p.parts.length > 0);
  const recent = scope
    .flatMap((a) => a.g.expenses.map((e) => ({ e, a })))
    .sort((x, y) => (x.e.date < y.e.date ? 1 : x.e.date > y.e.date ? -1 : 0))
    .slice(0, 5);
  const label = total > 0 ? 'En total te deben' : total < 0 ? 'En total debes' : 'Estás a mano';
  const color = total > 0 ? '#5fd39a' : total < 0 ? '#ff8a80' : '#ffffff';
  const showAccounts = nav.acc === 'all' && multi;

  return (
    <div className="grid-2">
      <div className="stack">
        <section className="hero" aria-label="Tu saldo">
          <div>
            <div className="label">{label}</div>
            <div className="amount" style={{ color }}>{clp(Math.abs(total))}</div>
            {showAccounts && (
              <div className="hero-accounts">
                {nets.map(({ a, v }) => <span key={a.g.groupId}>{a.g.groupName} {v > 0 ? '+' : ''}{clp(v)}</span>)}
              </div>
            )}
          </div>
          <div className="hero-stats">
            <div>
              <span className="k"><i><Icon name="home" size={13} stroke={2.2} /></i>{nav.acc === 'all' && multi ? 'Gastaron este mes' : 'Gastado este mes'}</span>
              <strong>{clp(spent)}</strong>
            </div>
            <div>
              <span className="k"><i><Icon name="person" size={13} stroke={2.2} /></i>Tu parte</span>
              <strong>{clp(mine)}</strong>
            </div>
          </div>
          <button className="btn ghost-light block" style={{ height: 48, borderRadius: 14 }} onClick={() => nav.go('saldos')}>Saldar cuentas</button>
        </section>

        {showAccounts && (
          <section className="card" aria-label="Tus cuentas">
            <div className="card-title">Tus cuentas</div>
            <div className="card-sub">Toca una para ver solo esa cuenta</div>
            {nets.map(({ a, v }) => {
              const n = a.g.members.filter((m) => m.status === 'active').length;
              return (
                <button key={a.g.groupId} className="row click" onClick={() => nav.setAcc(a.g.groupId)}>
                  <AccTile acc={a} />
                  <span className="row-main"><strong>{a.g.groupName}</strong><span>{n} {n === 1 ? 'persona' : 'personas'}</span></span>
                  <span className="row-end"><strong style={{ color: tone(v) }}>{clp(Math.abs(v))}</strong><span style={{ color: tone(v) }}>{v > 0 ? 'te deben' : v < 0 ? 'debes' : 'a mano'}</span></span>
                </button>
              );
            })}
          </section>
        )}
      </div>

      <div className="stack">
        <section className="card" aria-label="Últimos movimientos">
          <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            Últimos movimientos
            <button className="btn link" onClick={() => nav.go('gastos')}>Ver todos</button>
          </div>
          {recent.map(({ e, a }) => (
            <ExpenseRow key={a.g.groupId + e.id} expense={e} g={a.g} acc={multi ? a : undefined} onOpen={() => nav.openDetail(a.g.groupId, e.id)} />
          ))}
          {!recent.length && (
            <div className="empty">
              Aún no hay gastos.
              <button className="btn primary" onClick={nav.openAdd}><Icon name="plus" size={18} />Agregar gasto</button>
            </div>
          )}
        </section>

        <section className="card" aria-label="Con cada persona">
          <div className="card-title">Con cada persona</div>
          <div className="card-sub">{nav.acc === 'all' && multi ? 'El total suma todas las cuentas que comparten' : 'Lo que se deben'}</div>
          {people.map((p) => {
            const many = p.parts.length > 1;
            const isOpen = many && !!open[p.key];
            const only = byId.get(p.parts[0].groupId);
            return (
              <div key={p.key} className="person-row">
                <button className="row click" onClick={() => many && setOpen((o) => ({ ...o, [p.key]: !o[p.key] }))} aria-expanded={many ? isOpen : undefined}>
                  <span className="avatar" style={{ background: p.color }} aria-hidden="true">{p.name[0]?.toUpperCase()}</span>
                  <span className="row-main">
                    <strong>{p.name}</strong>
                    <span>{many ? `En ${p.parts.length} cuentas · ${isOpen ? 'ocultar detalle' : 'toca para ver el detalle'}` : multi ? only?.g.groupName : p.total > 0 ? `${p.name} te debe` : p.total < 0 ? `Le debes a ${p.name}` : 'Están a mano'}</span>
                  </span>
                  <span className="row-end">
                    <strong style={{ color: tone(p.total) }}>{clp(Math.abs(p.total))}</strong>
                    <span style={{ color: tone(p.total) }}>{p.total > 0 ? 'te debe' : p.total < 0 ? 'le debes' : 'a mano'}</span>
                  </span>
                </button>
                {isOpen && (
                  <div className="breakdown">
                    {p.parts.map((x) => (
                      <div key={x.groupId}><AccTag acc={byId.get(x.groupId)} /><span style={{ color: tone(x.net), fontWeight: 700 }}>{rel(x.net)}</span></div>
                    ))}
                    <div className="breakdown-total"><span>Total con {p.name}</span><span style={{ color: tone(p.total) }}>{rel(p.total)}</span></div>
                  </div>
                )}
              </div>
            );
          })}
          {!people.length && (
            <div className="empty">
              Invita a alguien para dividir gastos.
              <div style={{ marginTop: 10 }}><button className="btn primary" onClick={() => nav.go('ajustes')}>Invitar desde Ajustes</button></div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
