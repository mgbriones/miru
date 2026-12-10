import { useState } from 'react';
import { clp, longDay, shareOf, type Expense, type Payment } from '../../core';
import type { Nav } from '../../App';
import type { AppData } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTag, inScope, namesFor, paidBy, payersOf, useAccounts, type Acc } from '../accounts';
import { CatTile } from '../common';
import { Icon } from '../Icon';
import { rangeLabel } from '../Filters';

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

/** Movimientos de todas las cuentas (o de la filtrada) en el rango de fechas elegido. El resumen del rango está en Saldos. */
export function Expenses({ nav }: { nav: Nav }) {
  const { updateGroup } = useStore();
  const { accs, multi } = useAccounts();
  const [query, setQuery] = useState('');
  const scope = inScope(accs, nav.acc);
  const { from, to } = nav.range;
  const q = query.trim().toLowerCase();
  const inRange = (d: string) => d >= from && d <= to;
  const byPayer = nav.payer !== 'all';
  const payerName = byPayer ? payersOf(scope).find((p) => p.key === nav.payer)?.name : undefined;

  const items: Item[] = scope.flatMap((a) => [
    ...a.g.expenses.filter((e) => inRange(e.date) && (!q || e.description.toLowerCase().includes(q)) && (!byPayer || paidBy(a, e.payerId, nav.payer))).map((v) => ({ kind: 'e' as const, v, a })),
    ...(q ? [] : a.g.payments.filter((p) => inRange(p.date) && (!byPayer || paidBy(a, p.fromId, nav.payer))).map((v) => ({ kind: 'p' as const, v, a }))),
  ]).sort((x, y) => (x.v.date < y.v.date ? 1 : x.v.date > y.v.date ? -1 : 0));
  const days: { day: string; items: Item[] }[] = [];
  for (const it of items) {
    const last = days[days.length - 1];
    if (last?.day === it.v.date) last.items.push(it);
    else days.push({ day: it.v.date, items: [it] });
  }

  const deletePayment = (a: Acc, p: Payment) =>
    updateGroup(a.g.groupId, (d) => ({ ...d, payments: d.payments.filter((x) => x.id !== p.id) }), 'Pago borrado', true);

  return (
    <>
      <div className="list-head">
        <strong>{rangeLabel(nav.range)}{payerName ? ` · ${payerName === 'Tú' ? 'pagaste tú' : 'pagó ' + payerName}` : ''}</strong>
        <span>
          {payerName
            ? `${clp(items.reduce((t, it) => t + (it.kind === 'e' ? it.v.amount : 0), 0))} en ${items.filter((it) => it.kind === 'e').length} ${items.filter((it) => it.kind === 'e').length === 1 ? 'gasto' : 'gastos'}`
            : `${items.length} ${items.length === 1 ? 'movimiento' : 'movimientos'}`}
        </span>
      </div>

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
          {q ? 'Ningún gasto coincide con la búsqueda.' : payerName ? `${payerName === 'Tú' ? 'No pagaste' : payerName + ' no pagó'} nada con estos filtros.` : 'No hay movimientos en estas fechas.'}
        </div>
      )}
    </>
  );
}
