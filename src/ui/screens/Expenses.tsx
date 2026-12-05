import { useState } from 'react';
import { clp, longDay, monthName, shareOf, type Expense, type Payment } from '../../core';
import type { Nav } from '../../App';
import { useStore } from '../../data/store';
import { Avatar, CatTile, Sheet, useNames } from '../common';
import { Icon } from '../Icon';

/** Una fila de gasto con lo que significa para ti. */
export function ExpenseRow({ expense: e, onOpen }: { expense: Expense; onOpen: () => void }) {
  const { data } = useStore();
  const { name, me } = useNames();
  const cat = data.categories.find((c) => c.id === e.categoryId);
  const mine = shareOf(e.shares, me);
  const n = e.shares.length;
  let you: string;
  let fg: string;
  if (e.payerId === me) {
    const lent = e.amount - mine;
    you = lent > 0 ? 'Prestaste ' + clp(lent) : 'Solo tuyo';
    fg = lent > 0 ? 'var(--good)' : 'var(--muted)';
  } else if (mine > 0) {
    you = 'Te toca ' + clp(mine);
    fg = 'var(--bad)';
  } else {
    you = 'No participas';
    fg = 'var(--faint)';
  }
  const meta = (e.payerId === me ? 'Pagaste' : `Pagó ${name(e.payerId)}`) + (n > 1 ? ` · ${n} personas${e.mode === 'amounts' ? ', montos distintos' : ''}` : ' · personal');
  return (
    <button className="row click" onClick={onOpen}>
      <CatTile cat={cat} />
      <span className="row-main"><strong>{e.description}</strong><span>{meta}</span></span>
      <span className="row-end"><strong>{clp(e.amount)}</strong><span style={{ color: fg }}>{you}</span></span>
    </button>
  );
}

function PaymentRow({ payment: p, onDelete }: { payment: Payment; onDelete: () => void }) {
  const { name, me } = useNames();
  return (
    <div className="row">
      <span className="icon-tile" style={{ background: 'var(--good-bg)', color: 'var(--good)' }}><Icon name="pago" /></span>
      <span className="row-main">
        <strong>{name(p.fromId)} {p.fromId === me ? 'pagaste' : 'pagó'} a {p.toId === me ? 'ti' : name(p.toId)}</strong>
        <span>Pago para quedar a mano</span>
      </span>
      <span className="row-end"><strong>{clp(p.amount)}</strong></span>
      <button className="icon-btn" onClick={onDelete} aria-label="Borrar pago"><Icon name="trash" size={16} /></button>
    </div>
  );
}

export function Expenses({ nav }: { nav: Nav }) {
  const { data, update } = useStore();
  const { name } = useNames();
  const [query, setQuery] = useState('');
  const [person, setPerson] = useState('all');
  const [cat, setCat] = useState('all');
  const [showFilter, setShowFilter] = useState(false);

  const q = query.trim().toLowerCase();
  const expenses = data.expenses.filter((e) =>
    e.date.slice(0, 7) === nav.month &&
    (person === 'all' || e.payerId === person || e.shares.some((s) => s.memberId === person)) &&
    (cat === 'all' || e.categoryId === cat) &&
    (!q || e.description.toLowerCase().includes(q)),
  );
  const payments = cat !== 'all' || q ? [] : data.payments.filter((p) =>
    p.date.slice(0, 7) === nav.month && (person === 'all' || p.fromId === person || p.toId === person),
  );
  type Item = { kind: 'e'; v: Expense } | { kind: 'p'; v: Payment };
  const items: Item[] = [...expenses.map((v) => ({ kind: 'e' as const, v })), ...payments.map((v) => ({ kind: 'p' as const, v }))]
    .sort((a, b) => (a.v.date < b.v.date ? 1 : a.v.date > b.v.date ? -1 : 0));
  const days: { day: string; items: Item[] }[] = [];
  for (const it of items) {
    const last = days[days.length - 1];
    if (last?.day === it.v.date) last.items.push(it);
    else days.push({ day: it.v.date, items: [it] });
  }
  const activeFilters = (person !== 'all' ? 1 : 0) + (cat !== 'all' ? 1 : 0);
  const total = expenses.reduce((t, e) => t + e.amount, 0);

  const deletePayment = (p: Payment) =>
    update((d) => ({ ...d, payments: d.payments.filter((x) => x.id !== p.id) }), 'Pago borrado', true);

  return (
    <>
      <div style={{ display: 'flex', gap: 8 }}>
        <label className="sr-only" htmlFor="q">Buscar gastos</label>
        <div style={{ position: 'relative', flex: 1 }}>
          <span style={{ position: 'absolute', left: 14, top: 15, color: 'var(--faint)' }}><Icon name="search" size={18} /></span>
          <input id="q" className="input" style={{ paddingLeft: 42, height: 48 }} placeholder="Buscar gastos" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <button className="icon-btn" style={{ width: 48, height: 48 }} onClick={() => setShowFilter(true)} aria-label="Filtros">
          <Icon name="filter" />
          {activeFilters > 0 && <span className="badge">{activeFilters}</span>}
        </button>
      </div>

      {activeFilters > 0 && (
        <div className="chips">
          {person !== 'all' && <button className="chip" onClick={() => setPerson('all')}>{name(person)} <Icon name="close" size={14} /></button>}
          {cat !== 'all' && <button className="chip" onClick={() => setCat('all')}>{data.categories.find((c) => c.id === cat)?.name} <Icon name="close" size={14} /></button>}
        </div>
      )}

      <p style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>
        {expenses.length} {expenses.length === 1 ? 'gasto' : 'gastos'} en {monthName(nav.month)} · {clp(total)}
      </p>

      {days.map((g) => (
        <section key={g.day} className="stack" style={{ gap: 8 }}>
          <h2 className="day-head">{longDay(g.day)}</h2>
          <div className="card">
            {g.items.map((it) => it.kind === 'e'
              ? <ExpenseRow key={it.v.id} expense={it.v} onOpen={() => nav.openDetail(it.v.id)} />
              : <PaymentRow key={it.v.id} payment={it.v} onDelete={() => deletePayment(it.v)} />)}
          </div>
        </section>
      ))}
      {!days.length && (
        <div className="card empty">
          {q || activeFilters ? 'Ningún gasto coincide con la búsqueda.' : `Aún no hay gastos en ${monthName(nav.month)}.`}
          {!q && !activeFilters && <button className="btn primary" onClick={nav.openAdd}><Icon name="plus" size={18} />Agregar gasto</button>}
        </div>
      )}

      {showFilter && (
        <Sheet title="Filtrar" label="Filtrar gastos" onClose={() => setShowFilter(false)}>
          <div className="field">Persona
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              <button className="chip" aria-pressed={person === 'all'} onClick={() => setPerson('all')}>Todos</button>
              {data.members.map((m) => (
                <button key={m.id} className="chip" aria-pressed={person === m.id} onClick={() => setPerson(m.id)}>
                  <Avatar member={m} size="sm" />{name(m.id)}
                </button>
              ))}
            </div>
          </div>
          <div className="field">Tipo de gasto
            <div className="chips" style={{ flexWrap: 'wrap' }}>
              <button className="chip" aria-pressed={cat === 'all'} onClick={() => setCat('all')}>Todos</button>
              {data.categories.map((c) => (
                <button key={c.id} className="chip" aria-pressed={cat === c.id} onClick={() => setCat(c.id)}>{c.name}</button>
              ))}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button className="btn" onClick={() => { setPerson('all'); setCat('all'); }}>Limpiar</button>
            <button className="btn primary block" onClick={() => setShowFilter(false)}>Ver {expenses.length} {expenses.length === 1 ? 'gasto' : 'gastos'}</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
