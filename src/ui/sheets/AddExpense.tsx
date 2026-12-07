import { useMemo, useState, type ReactNode } from 'react';
import {
  checkAmounts, clp, dayKey, fillRemaining, formatTyping, longDay, parseDay, parseQuickAdd, splitEqual, toAmount,
  type Expense, type Id, type Share,
} from '../../core';
import type { Nav } from '../../App';
import { newId } from '../../data/appData';
import type { AppData } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTile, namesFor, useAccounts } from '../accounts';
import { Avatar, CatTile, Sheet } from '../common';
import { Icon } from '../Icon';
import { PhotoImport } from '../PhotoImport';

interface Props {
  nav: Nav;
  /** Cuenta del gasto que se edita (para uno nuevo, se elige en el formulario). */
  groupId?: string;
  editId?: string;
  onClose: () => void;
}

/**
 * Agregar o editar un gasto. Si la persona tiene varias cuentas, lo primero es elegir en cuál va:
 * al cambiarla, el formulario muestra a los integrantes y los tipos de gasto de esa cuenta.
 */
export function AddExpense({ nav, groupId, editId, onClose }: Props) {
  const { data } = useStore();
  const { accs, byId, multi } = useAccounts();
  const [gid, setGid] = useState(groupId ?? (nav.acc !== 'all' && byId.has(nav.acc) ? nav.acc : data.groupId));
  const acc = byId.get(gid) ?? accs[0];
  const picker = multi && !editId ? (
    <div className="stack" style={{ gap: 8 }}>
      <span style={{ fontSize: 13, fontWeight: 700, color: '#4a4d53' }}>¿En qué cuenta?</span>
      <div className="acc-picker" role="group" aria-label="Cuenta del gasto">
        {accs.map((a) => {
          const on = a.g.groupId === acc.g.groupId;
          const n = a.g.members.filter((m) => m.status === 'active').length;
          return (
            <button key={a.g.groupId} aria-pressed={on} onClick={() => setGid(a.g.groupId)} style={{ borderColor: on ? a.color : undefined, background: on ? a.tint : undefined }}>
              <AccTile acc={a} size={36} />
              <span className="row-main"><strong style={{ fontSize: 14 }}>{a.g.groupName}</strong><span style={{ fontSize: 12 }}>{n} {n === 1 ? 'persona' : 'personas'}</span></span>
            </button>
          );
        })}
      </div>
    </div>
  ) : null;
  // Al cambiar de cuenta el formulario parte de nuevo con la gente y los tipos de esa cuenta.
  return <ExpenseForm key={acc.g.groupId} nav={nav} g={acc.g} editId={editId} onClose={onClose} picker={picker} />;
}

function ExpenseForm({ nav, g, editId, onClose, picker }: { nav: Nav; g: AppData; editId?: string; onClose: () => void; picker: ReactNode }) {
  const { updateGroup } = useStore();
  const data = g;
  const update = (fn: (d: AppData) => AppData, text?: string, undoable?: boolean) => updateGroup(g.groupId, fn, text, undoable);
  const { name, me } = namesFor(g);
  const editing = editId ? data.expenses.find((e) => e.id === editId) : undefined;
  const active = data.members.filter((m) => m.status === 'active').map((m) => m.id);
  const yesterday = useMemo(() => { const d = parseDay(nav.today); d.setDate(d.getDate() - 1); return dayKey(d); }, [nav.today]);
  const defaultDate = nav.today;
  const defaultCat = data.categories.find((c) => c.icon === 'super')?.id ?? data.categories[0]?.id ?? '';

  const [mode, setMode] = useState<'uno' | 'varios'>('uno');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? defaultCat);
  const [payerId, setPayerId] = useState(editing?.payerId ?? me);
  const [splitIds, setSplitIds] = useState<Id[]>(editing ? editing.shares.map((s) => s.memberId) : active);
  const [splitMode, setSplitMode] = useState<'equal' | 'amounts'>(editing?.mode ?? 'equal');
  const [drafts, setDrafts] = useState<Record<Id, string>>(
    editing?.mode === 'amounts' ? Object.fromEntries(editing.shares.map((s) => [s.memberId, String(s.amount)])) : {},
  );
  const [date, setDate] = useState(editing?.date ?? defaultDate);
  const [note, setNote] = useState(editing?.description ?? '');
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [catOverride, setCatOverride] = useState<Record<number, Id>>({});
  const [confirming, setConfirming] = useState(false);
  // Varios gastos: al revisar se elige si cada uno va en partes iguales o con montos por persona.
  const [multiSplit, setMultiSplit] = useState<'equal' | 'amounts'>('equal');
  const [itemDrafts, setItemDrafts] = useState<Record<number, Record<Id, string>>>({});
  const [openItems, setOpenItems] = useState<Record<number, boolean>>({});

  // Personas que se pueden elegir: activas + las que ya estaban en el gasto que se edita.
  const formPeople = data.members.filter((m) => m.status === 'active' || splitIds.includes(m.id) || payerId === m.id);
  const total = toAmount(amount);
  const ordered = (ids: Id[]) => data.members.map((m) => m.id).filter((id) => ids.includes(id));
  const entries: Share[] = splitIds.map((memberId) => ({ memberId, amount: toAmount(drafts[memberId]) }));
  const sum = entries.reduce((t, s) => t + s.amount, 0);
  const left = total - sum;
  const empties = entries.filter((s) => !s.amount).map((s) => s.memberId);

  const clearErr = () => error && setError('');
  const togglePerson = (id: Id) => { setSplitIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ordered([...ids, id]))); clearErr(); };

  const saveOne = () => {
    if (!total) return setError('Ingresa el monto.');
    if (!splitIds.length) return setError('Elige entre quiénes se divide.');
    if (!date) return setError('Elige la fecha.');
    let shares: Share[];
    if (splitMode === 'amounts') {
      const check = checkAmounts(total, entries);
      if (!check.ok) {
        return setError(check.reason === 'empty' ? 'Escribe cuánto le toca a cada persona.'
          : check.reason === 'short' ? `Faltan ${clp(check.diff)} por asignar para llegar a ${clp(total)}.`
          : `Los montos suman ${clp(sum)}, más que el total de ${clp(total)}.`);
      }
      shares = check.shares;
    } else {
      shares = splitEqual(total, splitIds, payerId);
    }
    const cat = data.categories.find((c) => c.id === categoryId);
    const exp: Expense = {
      id: editing?.id ?? newId(), date, description: note.trim() || cat?.name || 'Gasto', categoryId, amount: total, payerId, mode: splitMode, shares,
    };
    update(
      (d) => ({ ...d, expenses: editing ? d.expenses.map((x) => (x.id === exp.id ? exp : x)) : [exp, ...d.expenses] }),
      editing ? 'Gasto actualizado' : `Gasto agregado en ${g.groupName}: ${clp(total)}`,
      true,
    );
    onClose();
  };

  // ----- Varios gastos -----
  const parsed = useMemo(() => parseQuickAdd(text, data.members.filter((m) => m.status === 'active'), data.categories, me, nav.today), [text, data.members, data.categories, me, nav.today]);
  const items = parsed.items.map((it) => ({ ...it, categoryId: catOverride[it.line] ?? it.categoryId, reviewed: catOverride[it.line] !== undefined }));
  const multiTotal = items.reduce((t, it) => t + it.amount, 0);
  const toReview = items.filter((it) => !it.guessed && !it.reviewed).length;
  const unknownPayers = [...new Set(items.flatMap((it) => (it.payerUnknown ? [it.payerUnknown] : [])))];
  /** Con montos distintos, cada gasto de más de una persona lleva lo que le toca a cada una. */
  // Si no se escribió ningún monto en un gasto, queda en partes iguales (lo que muestran los campos vacíos).
  const showAmounts = (it: (typeof items)[number]) => multiSplit === 'amounts' && (it.split ?? splitIds).length > 1;
  const byAmounts = (it: (typeof items)[number]) => showAmounts(it) && Object.values(itemDrafts[it.line] ?? {}).some((v) => toAmount(v) > 0);
  const itemEntries = (it: (typeof items)[number]): Share[] =>
    ordered(it.split ?? splitIds).map((memberId) => ({ memberId, amount: toAmount(itemDrafts[it.line]?.[memberId]) }));
  const perPerson: Record<Id, number> = {};
  items.forEach((it) => {
    const shares = byAmounts(it) ? itemEntries(it) : splitEqual(it.amount, it.split ?? splitIds, it.payerId ?? payerId);
    shares.forEach((s) => { perPerson[s.memberId] = (perPerson[s.memberId] ?? 0) + s.amount; });
  });
  const cycleCat = (line: number, current: Id) => {
    const i = data.categories.findIndex((c) => c.id === current);
    setCatOverride((o) => ({ ...o, [line]: data.categories[(i + 1) % data.categories.length].id }));
  };
  const reviewMulti = () => {
    if (!items.length) return setError('Escribe al menos un gasto con su monto.');
    if (!splitIds.length && items.some((it) => !it.split)) return setError('Elige entre quiénes se dividen.');
    setError('');
    setConfirming(true);
  };
  const saveMulti = () => {
    const news: Expense[] = [];
    for (const it of items) {
      const ids = it.split ?? splitIds;
      if (!byAmounts(it)) {
        news.push({ id: newId(), date: it.date ?? date, description: it.description, categoryId: it.categoryId, amount: it.amount, payerId: it.payerId ?? payerId, mode: 'equal', shares: splitEqual(it.amount, ids, it.payerId ?? payerId) });
        continue;
      }
      const check = checkAmounts(it.amount, itemEntries(it));
      if (!check.ok) {
        return setError(`En «${it.description}»: ` + (check.reason === 'empty' ? 'escribe cuánto le toca a cada persona.'
          : check.reason === 'short' ? `faltan ${clp(check.diff)} para llegar a ${clp(it.amount)}.`
          : `los montos suman más que ${clp(it.amount)}.`));
      }
      news.push({ id: newId(), date: it.date ?? date, description: it.description, categoryId: it.categoryId, amount: it.amount, payerId: it.payerId ?? payerId, mode: 'amounts', shares: check.shares });
    }
    update((d) => ({ ...d, expenses: [...news, ...d.expenses] }), `${news.length} gastos agregados en ${g.groupName} · ${clp(multiTotal)}`, true);
    onClose();
  };

  const status = !total ? { txt: 'Primero ingresa el monto total', v: '', bg: 'var(--bg)', fg: 'var(--muted)' }
    : left === 0 ? { txt: '✓ Cuadra con el total', v: clp(total), bg: 'var(--good-bg)', fg: 'var(--good-ink)' }
    : left > 0 ? { txt: 'Faltan por asignar', v: clp(left), bg: 'var(--warn-bg)', fg: 'var(--warn-ink)' }
    : { txt: 'Te pasaste del total por', v: clp(-left), bg: 'var(--bad-bg)', fg: 'var(--bad-ink)' };

  const isMulti = mode === 'varios' && !editing;

  return (
    <Sheet title={editing ? 'Editar gasto' : confirming ? 'Revisa antes de agregar' : 'Agregar gasto'} label="Agregar gasto" onClose={onClose}>
      {!confirming && picker}
      {!editing && !confirming && (
        <div className="seg" role="group" aria-label="Cantidad de gastos">
          <button aria-pressed={mode === 'uno'} onClick={() => { setMode('uno'); setError(''); }}>Un gasto</button>
          <button aria-pressed={mode === 'varios'} onClick={() => { setMode('varios'); setError(''); }}>Varios gastos</button>
        </div>
      )}
      {/* Desde fotos de boletas: lo leído se suma a la lista de Varios gastos para revisarlo. */}
      {!editing && !confirming && (
        <PhotoImport today={nav.today} onLines={(ls) => { setMode('varios'); setCatOverride({}); setText((t) => [t.trim(), ...ls].filter(Boolean).join('\n')); clearErr(); }} />
      )}

      {confirming ? (
        <>
          <div className="notice" style={{ background: 'var(--info-bg)', color: 'var(--info-ink)' }}>
            <span>{items.length} gastos · {items.some((it) => it.payerId) ? 'cada uno con quién pagó' : payerId === me ? 'pagaste tú' : `pagó ${name(payerId)}`} · {items.every((it) => it.date) ? 'cada uno con su fecha' : items.some((it) => it.date) ? `los sin fecha, ${longDay(date)}` : longDay(date)}</span>
            <strong style={{ fontSize: 17 }}>{clp(multiTotal)}</strong>
          </div>
          {unknownPayers.length > 0 && (
            <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>
              {unknownPayers.join(', ')} no {unknownPayers.length === 1 ? 'está' : 'están'} en {g.groupName}: esos gastos quedan como pagados por {payerId === me ? 'ti' : name(payerId)}.
            </div>
          )}
          {toReview > 0 && <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>{toReview} {toReview === 1 ? 'gasto quedó' : 'gastos quedaron'} en "Otros". Vuelve a editar si quieres cambiarlos.</div>}
          <div className="field">¿Cómo se divide cada gasto?
            <div className="seg small" role="group" aria-label="Cómo se divide cada gasto">
              <button aria-pressed={multiSplit === 'equal'} onClick={() => { setMultiSplit('equal'); clearErr(); }}>Partes iguales</button>
              <button aria-pressed={multiSplit === 'amounts'} onClick={() => { setMultiSplit('amounts'); clearErr(); }}>Montos distintos</button>
            </div>
          </div>
          <div className="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
            {items.map((it) => {
              const c = data.categories.find((x) => x.id === it.categoryId);
              const ids = ordered(it.split ?? splitIds);
              const amounts = showAmounts(it);
              const touched = byAmounts(it);
              const es = touched ? itemEntries(it) : [];
              const falta = it.amount - es.reduce((t, x) => t + x.amount, 0);
              return (
                <div key={it.line} style={{ borderTop: '1px solid var(--line-2)' }} className="multi-item">
                  {/* Con montos distintos, cada gasto se abre para escribir los montos; parten cerrados. */}
                  <button type="button" className="row multi-head" disabled={!amounts} aria-expanded={amounts ? !!openItems[it.line] : undefined}
                    onClick={() => setOpenItems((o) => ({ ...o, [it.line]: !o[it.line] }))}>
                    <CatTile cat={c} size={36} />
                    <span className="row-main">
                      <strong>{it.date && <span className="item-date">{Number(it.date.slice(8))}/{Number(it.date.slice(5, 7))}</span>}{it.description}</strong>
                      <span style={{ color: touched && falta !== 0 ? 'var(--warn-ink)' : undefined }}>
                        {it.payerId ? (it.payerId === me ? 'pagaste tú · ' : `pagó ${name(it.payerId)} · `) : ''}
                        {ids.length === 1 ? 'solo ' + name(ids[0]) : !touched ? `${ids.length} personas, partes iguales` : falta === 0 ? `entre ${ids.length}, montos distintos ✓` : falta > 0 ? `faltan ${clp(falta)}` : `sobran ${clp(-falta)}`}
                      </span>
                    </span>
                    <strong>{clp(it.amount)}</strong>
                    {amounts && <span className="chev" aria-hidden="true"><Icon name={openItems[it.line] ? 'up' : 'down'} size={16} stroke={2.4} /></span>}
                  </button>
                  {amounts && openItems[it.line] && (
                    <div className="shares" style={{ paddingBottom: 10 }}>
                      {ids.map((id) => (
                        <div className="share-row" key={id}>
                          <Avatar member={data.members.find((m) => m.id === id)} size="sm" />
                          <strong style={{ flex: 1 }}>{name(id)}</strong>
                          <span className="money">$<input inputMode="numeric" aria-label={`Monto de ${name(id)} en ${it.description}`}
                            value={formatTyping(itemDrafts[it.line]?.[id] ?? '')} placeholder={formatTyping(String(Math.round(it.amount / ids.length)))}
                            onChange={(e) => { setItemDrafts((d) => ({ ...d, [it.line]: { ...d[it.line], [id]: e.target.value } })); clearErr(); }} /></span>
                        </div>
                      ))}
                      {touched ? (
                        <div className="share-status" style={falta === 0 ? { background: 'var(--good-bg)', color: 'var(--good-ink)' } : falta > 0 ? { background: 'var(--warn-bg)', color: 'var(--warn-ink)' } : { background: 'var(--bad-bg)', color: 'var(--bad-ink)' }}>
                          <span>{falta === 0 ? '✓ Cuadra con el total' : falta > 0 ? 'Faltan por asignar' : 'Te pasaste del total por'}</span>
                          <strong>{falta === 0 ? clp(it.amount) : clp(Math.abs(falta))}</strong>
                        </div>
                      ) : (
                        <div className="share-status" style={{ background: 'var(--info-bg)', color: 'var(--info-ink)' }}><span>Sin montos, queda en partes iguales</span></div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
            <div className="card-sub" style={{ paddingTop: 10 }}>Así queda la parte de cada uno</div>
            {ordered(Object.keys(perPerson)).map((id) => (
              <div className="row" key={id}>
                <Avatar member={data.members.find((m) => m.id === id)} size="sm" />
                <span className="row-main"><strong>{name(id)}</strong></span>
                <strong>{clp(perPerson[id])}</strong>
              </div>
            ))}
          </div>
          {error && <div className="alert" role="alert">{error}</div>}
          <div className="sheet-cta two">
            <button className="btn big" onClick={() => { setConfirming(false); setError(''); }}><Icon name="left" size={18} stroke={2.4} />Editar</button>
            <button className="btn cta block" onClick={saveMulti}><Icon name="check" size={22} stroke={2.6} />Confirmar y agregar</button>
          </div>
        </>
      ) : (
        <>
          {isMulti ? (
            <div className="stack" style={{ gap: 10 }}>
              <label className="field" htmlFor="multi">Un gasto por línea <span className="hint">Ej: "Super Lider 45.990", "uber 6500 solo Cata", "sushi 30 lucas entre yo y Diego"</span></label>
              <textarea id="multi" className="input" value={text} onChange={(e) => { setText(e.target.value); setCatOverride({}); clearErr(); }} placeholder={'Super Lider 45.990\nBencina 30.000\nPizza 18.000 para 2'} />
              {items.length > 0 && (
                <div className="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
                  {items.map((it) => {
                    const c = data.categories.find((x) => x.id === it.categoryId);
                    const flag = !it.guessed && !it.reviewed;
                    return (
                      <div className="row" key={it.line}>
                        <button onClick={() => cycleCat(it.line, it.categoryId)} aria-label={`Cambiar tipo de ${it.description}`} style={{ border: 0, background: 'transparent', padding: 0 }}><CatTile cat={c} size={36} /></button>
                        <span className="row-main">
                          <strong>{it.date && <span className="item-date">{Number(it.date.slice(8))}/{Number(it.date.slice(5, 7))}</span>}{it.description}</strong>
                          <span style={{ color: flag ? 'var(--warn-ink)' : undefined }}>{c?.name}{flag ? ' · Revisar categoría (toca el ícono)' : ''}</span>
                        </span>
                        <strong>{clp(it.amount)}</strong>
                      </div>
                    );
                  })}
                </div>
              )}
              {parsed.bad.length > 0 && <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>No encontré monto en: {parsed.bad.join(', ')}</div>}
            </div>
          ) : (
            <>
              <div className="amount-box">
                <label htmlFor="monto">¿Cuánto fue?</label>
                <div className={`amount-input ${total ? 'has' : ''}`}>
                  <span>$</span>
                  <input id="monto" inputMode="numeric" autoComplete="off" value={formatTyping(amount)} onChange={(e) => { setAmount(e.target.value); clearErr(); }} placeholder="0" style={{ width: `${Math.max(2, formatTyping(amount).length + 1)}ch` }} />
                </div>
              </div>
              <div className="cat-grid" role="group" aria-label="Tipo de gasto">
                {data.categories.map((c) => (
                  <button key={c.id} className="cat-btn" aria-pressed={categoryId === c.id} onClick={() => setCategoryId(c.id)} style={{ borderColor: categoryId === c.id ? c.color : undefined, background: categoryId === c.id ? c.tint : undefined }}>
                    <span style={{ color: c.color }}><Icon name={c.icon} size={22} /></span>{c.short}
                  </button>
                ))}
              </div>
            </>
          )}

          <div className="field">{isMulti ? 'Quién pagó todos' : 'Quién pagó'}
            <div className="chips">
              {formPeople.map((m) => (
                <button key={m.id} className="person-chip" aria-pressed={payerId === m.id} onClick={() => setPayerId(m.id)}>
                  <Avatar member={m} size="sm" />{name(m.id)}
                </button>
              ))}
            </div>
          </div>

          <div className="stack" style={{ gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>{isMulti ? 'Entre quiénes se dividen' : 'Entre quiénes se divide'}</span>
              <button className="btn link" onClick={() => setSplitIds(active)}>Todos</button>
            </div>
            {!isMulti && (
              <div className="seg small" role="group" aria-label="Cómo se divide">
                <button aria-pressed={splitMode === 'equal'} onClick={() => { setSplitMode('equal'); clearErr(); }}>Partes iguales</button>
                <button aria-pressed={splitMode === 'amounts'} onClick={() => { setSplitMode('amounts'); clearErr(); }}>Montos distintos</button>
              </div>
            )}
            <div className="split-people">
              {formPeople.map((m) => {
                const on = splitIds.includes(m.id);
                return (
                  <button key={m.id} className="split-person" aria-pressed={on} onClick={() => togglePerson(m.id)}>
                    <span className="face" style={{ background: m.color, opacity: on ? 1 : 0.35 }}>
                      {m.name[0]}
                      <span className="mark" style={{ background: on ? 'var(--good)' : '#c9c7c0' }}>{on ? '✓' : '+'}</span>
                    </span>
                    {name(m.id)}
                  </button>
                );
              })}
            </div>
            {!isMulti && splitMode === 'equal' && (
              <div className="notice" style={{ background: 'var(--info-bg)', color: 'var(--info-ink)' }}>
                <span>{!splitIds.length ? 'Elige al menos una persona' : splitIds.length === 1 ? 'Lo paga solo ' + name(splitIds[0]) : `Entre ${splitIds.length} personas`}</span>
                <strong style={{ fontSize: 17 }}>{splitIds.length && total ? clp(total / splitIds.length) + (splitIds.length > 1 ? ' c/u' : '') : '$0'}</strong>
              </div>
            )}
            {!isMulti && splitMode === 'amounts' && (
              <>
                <div className="shares">
                  {ordered(splitIds).map((id) => (
                    <div className="share-row" key={id}>
                      <Avatar member={data.members.find((m) => m.id === id)} size="sm" />
                      <strong style={{ flex: 1 }}>{name(id)}</strong>
                      <span className="money">$<input inputMode="numeric" aria-label={`Monto de ${name(id)}`} value={formatTyping(drafts[id] ?? '')} placeholder={total && splitIds.length ? formatTyping(String(Math.round(total / splitIds.length))) : '0'} onChange={(e) => { setDrafts((d) => ({ ...d, [id]: e.target.value })); clearErr(); }} /></span>
                    </div>
                  ))}
                  <div className="share-status" style={{ background: status.bg, color: status.fg }}><span>{status.txt}</span><strong>{status.v}</strong></div>
                </div>
                {total > 0 && left > 0 && empties.length > 0 && (
                  <button className="btn sm" style={{ alignSelf: 'flex-start', color: 'var(--accent)' }} onClick={() => setDrafts(Object.fromEntries(fillRemaining(total, entries).map((s) => [s.memberId, String(s.amount)])))}>
                    Repartir {clp(left)} entre {empties.length === 1 ? name(empties[0]) : `los ${empties.length} sin monto`}
                  </button>
                )}
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="chip" aria-pressed={date === nav.today} onClick={() => setDate(nav.today)}>Hoy</button>
            <button className="chip" aria-pressed={date === yesterday} onClick={() => setDate(yesterday)}>Ayer</button>
            <label className="sr-only" htmlFor="fecha">Fecha del gasto</label>
            <input id="fecha" type="date" className="input" style={{ height: 40, width: 'auto', borderRadius: 20 }} value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          {!isMulti && (
            <label className="field">Nota <span className="hint">(opcional)</span>
              <input className="input" style={{ height: 44 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: compra en la feria" />
            </label>
          )}

          {error && <div className="alert" role="alert">{error}</div>}
          {/* Botón principal: grande y siempre visible al pie del formulario */}
          <div className="sheet-cta">
            <button className="btn cta block" onClick={isMulti ? reviewMulti : saveOne}>
              <Icon name={editing ? 'check' : 'plus'} size={24} stroke={2.6} />
              {isMulti ? (items.length ? `Revisar ${items.length} ${items.length === 1 ? 'gasto' : 'gastos'} · ${clp(multiTotal)}` : 'Revisar gastos') : editing ? 'Guardar cambios' : total ? `Agregar ${clp(total)}` : 'Agregar gasto'}
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}
