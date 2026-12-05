import { clp, monthName, netWith, pairwise, type MonthSummary } from '../../core';
import type { Nav } from '../../App';
import { useStore } from '../../data/store';
import { Avatar, CatTile, useNames } from '../common';
import { Icon } from '../Icon';
import { ExpenseRow } from './Expenses';

export function Home({ nav, summary }: { nav: Nav; summary: MonthSummary }) {
  const { data } = useStore();
  const { me } = useNames();
  const myNet = Math.round(summary.net[me] ?? 0);
  const owes = pairwise(nav.month, data.expenses, data.payments);
  const others = data.members.filter((m) => m.id !== me && (m.status === 'active' || Math.round(netWith(owes, me, m.id)) !== 0));
  const recent = [...data.expenses]
    .filter((e) => e.date.slice(0, 7) === nav.month)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, 5);
  const label = myNet > 0 ? 'En total te deben' : myNet < 0 ? 'En total debes' : 'Estás a mano';
  const color = myNet > 0 ? '#5fd39a' : myNet < 0 ? '#ff8a80' : '#ffffff';

  return (
    <div className="grid-2">
      <div className="stack">
        <section className="hero" aria-label="Tu saldo del mes">
          <div>
            <div className="label">{label}</div>
            <div className="amount" style={{ color }}>{clp(Math.abs(myNet))}</div>
          </div>
          <div className="hero-stats">
            <div>
              <span className="k"><i><Icon name="home" size={13} stroke={2.2} /></i>Gastó el grupo</span>
              <strong>{clp(summary.total)}</strong>
            </div>
            <div>
              <span className="k"><i><Icon name="person" size={13} stroke={2.2} /></i>Tu parte</span>
              <strong>{clp(summary.share[me] ?? 0)}</strong>
            </div>
          </div>
          <button className="btn ghost-light block" style={{ height: 48, borderRadius: 14 }} onClick={() => nav.go('saldos')}>Saldar cuentas</button>
        </section>

        <section className="card" aria-label="Con cada uno">
          <div className="card-title">Con cada uno</div>
          <div className="card-sub">Lo que se deben en {monthName(nav.month)}</div>
          {others.map((m) => {
            const v = Math.round(netWith(owes, me, m.id));
            return (
              <div className="row" key={m.id}>
                <Avatar member={m} />
                <div className="row-main">
                  <strong>{m.name}{m.status === 'archived' ? ' (archivado)' : ''}</strong>
                  <span>{v > 0 ? `${m.name} te debe` : v < 0 ? `Le debes a ${m.name}` : 'Están a mano'}</span>
                </div>
                <div className="row-end">
                  <strong style={{ color: v > 0 ? 'var(--good)' : v < 0 ? 'var(--bad)' : 'var(--muted)' }}>{clp(Math.abs(v))}</strong>
                </div>
              </div>
            );
          })}
          {!others.length && (
            <div className="empty">
              Invita a alguien para dividir gastos.
              <div style={{ marginTop: 10 }}><button className="btn primary" onClick={() => nav.go('ajustes')}>Invitar desde Ajustes</button></div>
            </div>
          )}
        </section>
      </div>

      <section className="card" aria-label="Últimos movimientos">
        <div className="card-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          Últimos movimientos
          <button className="btn link" onClick={() => nav.go('gastos')}>Ver todos</button>
        </div>
        {recent.map((e) => <ExpenseRow key={e.id} expense={e} onOpen={() => nav.openDetail(e.id)} />)}
        {!recent.length && (
          <div className="empty">
            <CatTile cat={data.categories[0]} />
            Aún no hay gastos en {monthName(nav.month)}.
            <button className="btn primary" onClick={nav.openAdd}><Icon name="plus" size={18} />Agregar gasto</button>
          </div>
        )}
      </section>
    </div>
  );
}
