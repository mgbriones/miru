import { useState } from 'react';
import { clp, longDay, pairwise, netWith, shareOf, type Expense, type Payment } from '../../core';
import type { Nav } from '../../App';
import type { AppData } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTag, inScope, namesFor, useAccounts, type Acc } from '../accounts';
import { CatTile } from '../common';
import { Icon } from '../Icon';

/** Una fila de gasto con lo que significa para ti. Con `acc`, muestra la etiqueta de su cuenta. */
export function ExpenseRow({ expense: e, g, acc, onOpen }: { expense: Expense; g: AppData; acc?: Acc; onOpen: () => void }) {
  const { name, me } = namesFor(g);
  const cat = g.categories.find((c) => c.id === e.categoryId);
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
      <span className="row-main"><strong>{e.description}</strong><span>{acc && <><AccTag acc={acc} />{' '}</>}{meta}</span></span>
      <span className="row-end"><strong>{clp(e.amount)}</strong><span style={{ color: fg }}>{you}</span></span>
    </button>
  );
}

function PaymentRow({ payment: p, g, acc, onDelete }: { payment: Payment; g: AppData; acc?: Acc; onDelete: () => void }) {
  const { name, me } = namesFor(g);
  return (
    <div className="row">
      <span className="icon-tile" style={{ background: 'var(--good-bg)', color: 'var(--good)' }}><Icon name="pago" /></span>
      <span className="row-main">
        <strong>{name(p.fromId)} {p.fromId === me ? 'pagaste' : 'pagó'} a {p.toId === me ? 'ti' : name(p.toId)}</strong>
        <span>{acc && <><AccTag acc={acc} />{' '}</>}Pago para quedar a mano</span>
      </span>
      <span className="row-end"><strong>{clp(p.amount)}</strong></span>
      <button className="icon-btn" onClick={onDelete} aria-label="Borrar pago"><Icon name="trash" size={16} /></button>
    </div>
  );
}

type Item = { kind: 'e'; v: Expense; a: Acc } | { kind: 'p'; v: Payment; a: Acc };

const fmtDay = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;

/** Movimientos de todas las cuentas (o de la filtrada) en el rango de fechas elegido. */
export function Expenses({ nav }: { nav: Nav }) {
  const { updateGroup } = useStore();
  const { accs, multi } = useAccounts();
  const [query, setQuery] = useState('');
  const scope = inScope(accs, nav.acc);
  const { from, to } = nav.range;
  const q = query.trim().toLowerCase();
  const inRange = (d: string) => d >= from && d <= to;

  const items: Item[] = scope.flatMap((a) => [
    ...a.g.expenses.filter((e) => inRange(e.date) && (!q || e.description.toLowerCase().includes(q))).map((v) => ({ kind: 'e' as const, v, a })),
    ...(q ? [] : a.g.payments.filter((p) => inRange(p.date)).map((v) => ({ kind: 'p' as const, v, a }))),
  ]).sort((x, y) => (x.v.date < y.v.date ? 1 : x.v.date > y.v.date ? -1 : 0));
  const days: { day: string; items: Item[] }[] = [];
  for (const it of items) {
    const last = days[days.length - 1];
    if (last?.day === it.v.date) last.items.push(it);
    else days.push({ day: it.v.date, items: [it] });
  }

  // Resumen del rango: solo los movimientos de esas fechas, no el acumulado.
  let spent = 0;
  let mine = 0;
  let owed = 0;
  let owe = 0;
  const byAcc: { a: Acc; v: number }[] = [];
  for (const a of scope) {
    const es = a.g.expenses.filter((e) => inRange(e.date));
    const ps = a.g.payments.filter((p) => inRange(p.date));
    const s = es.reduce((t, e) => t + e.amount, 0);
    spent += s;
    mine += es.reduce((t, e) => t + shareOf(e.shares, a.g.meId), 0);
    if (s) byAcc.push({ a, v: s });
    const owes = pairwise(null, es, ps);
    for (const m of a.g.members) {
      if (m.id === a.g.meId) continue;
      const v = Math.round(netWith(owes, a.g.meId, m.id));
      if (v > 0) owed += v; else owe -= v;
    }
  }
  const title = from === to ? `Resumen del ${fmtDay(from)}` : `Resumen del ${fmtDay(from)} al ${fmtDay(to)}`;

  const deletePayment = (a: Acc, p: Payment) =>
    updateGroup(a.g.groupId, (d) => ({ ...d, payments: d.payments.filter((x) => x.id !== p.id) }), 'Pago borrado', true);

  return (
    <>
      <section className="card range-summary" aria-label="Resumen del rango">
        <div className="range-head"><strong>{title}</strong><span>{items.length} {items.length === 1 ? 'movimiento' : 'movimientos'}</span></div>
        <div className="range-tiles">
          <div><span>Gastado</span><strong>{clp(spent)}</strong></div>
          <div><span>Tu parte</span><strong>{clp(mine)}</strong></div>
          <div className="good"><span>Te deben</span><strong>{clp(owed)}</strong></div>
          <div className="bad"><span>Debes</span><strong>{clp(owe)}</strong></div>
        </div>
        {multi && byAcc.length > 0 && (
          <div className="chips no-bar">
            {byAcc.map(({ a, v }) => <span key={a.g.groupId} className="acc-tag lg" style={{ background: a.tint, color: a.color }}>{a.g.groupName} {clp(v)}</span>)}
          </div>
        )}
      </section>

      <div style={{ position: 'relative' }}>
        <label className="sr-only" htmlFor="q">Buscar gastos</label>
        <span style={{ position: 'absolute', left: 14, top: 15, color: 'var(--faint)' }}><Icon name="search" size={18} /></span>
        <input id="q" className="input" style={{ paddingLeft: 42, height: 48 }} placeholder="Buscar gastos" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {days.map((g) => (
        <section key={g.day} className="stack" style={{ gap: 8 }}>
          <h2 className="day-head">{longDay(g.day)}</h2>
          <div className="card">
            {g.items.map((it) => it.kind === 'e'
              ? <ExpenseRow key={it.a.g.groupId + it.v.id} expense={it.v} g={it.a.g} acc={multi ? it.a : undefined} onOpen={() => nav.openDetail(it.a.g.groupId, it.v.id)} />
              : <PaymentRow key={it.a.g.groupId + it.v.id} payment={it.v} g={it.a.g} acc={multi ? it.a : undefined} onDelete={() => deletePayment(it.a, it.v as Payment)} />)}
          </div>
        </section>
      ))}
      {!days.length && (
        <div className="card empty">
          {q ? 'Ningún gasto coincide con la búsqueda.' : 'No hay movimientos en estas fechas.'}
          {!q && <button className="btn primary" onClick={nav.openAdd}><Icon name="plus" size={18} />Agregar gasto</button>}
        </div>
      )}
    </>
  );
}
