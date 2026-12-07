import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  checkAmounts, clp, dayKey, fillRemaining, formatTyping, guessCategory, longDay, parseDay, parseQuickAdd, splitEqual, toAmount,
  type Expense, type Id, type Share,
} from '../../core';
import type { Nav } from '../../App';
import { newId } from '../../data/appData';
import type { AppData } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTile, namesFor, useAccounts, type Acc } from '../accounts';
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

/** Lo escrito que se conserva al cambiar de cuenta (el formulario se arma de nuevo con la gente de la otra). */
interface Carry { mode: 'uno' | 'varios'; amount: string; note: string; text: string }

interface AccountChoice { list: Acc[]; current: Acc; pick: (id: string, carry: Carry) => void }

/**
 * Agregar o editar un gasto. Lo habitual (pagaste tú, partes iguales, hoy) viene listo y resumido;
 * cada cosa se abre en un panel solo si se toca. La cuenta se cambia con la píldora bajo el monto.
 */
export function AddExpense({ nav, groupId, editId, onClose }: Props) {
  const { data } = useStore();
  const { accs, byId, multi } = useAccounts();
  const [gid, setGid] = useState(groupId ?? (nav.acc !== 'all' && byId.has(nav.acc) ? nav.acc : data.groupId));
  const [carry, setCarry] = useState<Carry | undefined>(undefined);
  const acc = byId.get(gid) ?? accs[0];
  const accounts: AccountChoice | null = multi && !editId
    ? { list: accs, current: acc, pick: (id, c) => { setCarry(c); setGid(id); } }
    : null;
  // Al cambiar de cuenta el formulario parte de nuevo con la gente y los tipos de esa cuenta (lo escrito se mantiene).
  return <ExpenseForm key={acc.g.groupId} nav={nav} g={acc.g} editId={editId} onClose={onClose} accounts={accounts} carry={carry} />;
}

/** Panel que se abre sobre el formulario para una sola decisión (cuenta, tipo, quién pagó, cómo se divide, fecha). */
function Panel({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    // Escape cierra solo el panel, no el formulario de abajo.
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); } };
    window.addEventListener('keydown', onKey, true);
    ref.current?.querySelector<HTMLElement>('button, input')?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
  return (
    <div className="subpanel-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="subpanel" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <span className="subpanel-handle" aria-hidden="true" />
        <h3>{title}</h3>
        {children}
        <button className="btn primary big block" onClick={onClose}>Listo</button>
      </div>
    </div>
  );
}

/** Una fila del resumen: ícono, qué es, el valor elegido y una flecha. Abre su panel. */
function SummaryRow({ icon, label, value, onClick }: { icon: ReactNode; label: string; value: ReactNode; onClick: () => void }) {
  return (
    <button type="button" className="summary-row" onClick={onClick}>
      {icon}
      <span className="row-main"><span>{label}</span><strong>{value}</strong></span>
      <Icon name="right" size={18} />
    </button>
  );
}

function ExpenseForm({ nav, g, editId, onClose, accounts, carry }: { nav: Nav; g: AppData; editId?: string; onClose: () => void; accounts: AccountChoice | null; carry?: Carry }) {
  const { updateGroup } = useStore();
  const data = g;
  const update = (fn: (d: AppData) => AppData, text?: string, undoable?: boolean) => updateGroup(g.groupId, fn, text, undoable);
  const { name, me } = namesFor(g);
  const editing = editId ? data.expenses.find((e) => e.id === editId) : undefined;
  const active = data.members.filter((m) => m.status === 'active').map((m) => m.id);
  const yesterday = useMemo(() => { const d = parseDay(nav.today); d.setDate(d.getDate() - 1); return dayKey(d); }, [nav.today]);
  const defaultDate = nav.today;
  const otros = data.categories.find((c) => c.icon === 'otros')?.id ?? data.categories[0]?.id ?? '';

  const [mode, setMode] = useState<'uno' | 'varios'>(carry?.mode ?? 'uno');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : carry?.amount ?? '');
  const [categoryId, setCategoryId] = useState(editing?.categoryId ?? otros);
  // Mientras la persona no elija un tipo a mano, se adivina por lo que escribe en "¿En qué fue?".
  const [catTouched, setCatTouched] = useState(!!editing);
  const [payerId, setPayerId] = useState(editing?.payerId ?? me);
  const [splitIds, setSplitIds] = useState<Id[]>(editing ? editing.shares.map((s) => s.memberId) : active);
  const [splitMode, setSplitMode] = useState<'equal' | 'amounts'>(editing?.mode ?? 'equal');
  const [drafts, setDrafts] = useState<Record<Id, string>>(
    editing?.mode === 'amounts' ? Object.fromEntries(editing.shares.map((s) => [s.memberId, String(s.amount)])) : {},
  );
  const [date, setDate] = useState(editing?.date ?? defaultDate);
  const [note, setNote] = useState(editing?.description ?? carry?.note ?? '');
  const [error, setError] = useState('');
  const [text, setText] = useState(carry?.text ?? '');
  const [catOverride, setCatOverride] = useState<Record<number, Id>>({});
  const [confirming, setConfirming] = useState(false);
  const [panel, setPanel] = useState<'cuenta' | 'tipo' | 'pago' | 'divide' | 'fecha' | null>(null);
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
  const guessed = guessCategory(note, data.categories);
  const catId = catTouched ? categoryId : guessed?.id ?? categoryId;
  const cat = data.categories.find((c) => c.id === catId);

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
        setPanel('divide');
        return setError(check.reason === 'empty' ? 'Escribe cuánto le toca a cada persona.'
          : check.reason === 'short' ? `Faltan ${clp(check.diff)} por asignar para llegar a ${clp(total)}.`
          : `Los montos suman ${clp(sum)}, más que el total de ${clp(total)}.`);
      }
      shares = check.shares;
    } else {
      shares = splitEqual(total, splitIds, payerId);
    }
    const exp: Expense = {
      id: editing?.id ?? newId(), date, description: note.trim() || cat?.name || 'Gasto', categoryId: catId, amount: total, payerId, mode: splitMode, shares,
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
  const payer = data.members.find((m) => m.id === payerId);
  const each = splitIds.length ? total / splitIds.length : 0;
  const divideValue = !splitIds.length ? 'Elige al menos una persona'
    : splitIds.length === 1 ? 'Solo ' + name(splitIds[0])
    : isMulti ? `Entre ${splitIds.length} personas, partes iguales`
    : splitMode === 'amounts' ? `Montos distintos · ${splitIds.length} personas`
    : total ? `Partes iguales · ${clp(each)} c/u` : `Partes iguales · ${splitIds.length} personas`;
  const dateValue = date === nav.today ? 'Hoy' : date === yesterday ? 'Ayer' : longDay(date);
  const carryNow = (): Carry => ({ mode, amount, note, text });

  const summary = (
    <div className="summary" role="group" aria-label={isMulti ? 'Si la línea no lo dice' : 'Detalles del gasto'}>
      <SummaryRow
        icon={<Avatar member={payer} size="sm" />}
        label={isMulti ? 'Pagó (si la línea no lo dice)' : 'Pagó'}
        value={name(payerId)}
        onClick={() => setPanel('pago')}
      />
      <SummaryRow
        icon={<span className="summary-ico good"><Icon name="scale" size={16} stroke={2.2} /></span>}
        label="Se divide"
        value={divideValue}
        onClick={() => setPanel('divide')}
      />
      <SummaryRow
        icon={<span className="summary-ico info"><Icon name="calendar" size={16} stroke={2.2} /></span>}
        label={isMulti ? 'Fecha (si la línea no la dice)' : 'Fecha'}
        value={dateValue}
        onClick={() => setPanel('fecha')}
      />
    </div>
  );

  return (
    <Sheet title={editing ? 'Editar gasto' : confirming ? 'Revisa antes de agregar' : 'Nuevo gasto'} label={editing ? 'Editar gasto' : 'Nuevo gasto'} onClose={onClose}>
      {!editing && !confirming && (
        <div className="seg" role="group" aria-label="Cantidad de gastos">
          <button aria-pressed={mode === 'uno'} onClick={() => { setMode('uno'); setError(''); }}>Un gasto</button>
          <button aria-pressed={mode === 'varios'} onClick={() => { setMode('varios'); setError(''); }}>Varios gastos</button>
        </div>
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
            <div className="stack" style={{ gap: 12 }}>
              {/* Desde fotos de boletas o capturas: lo leído se suma a la lista para revisarlo. */}
              <PhotoImport today={nav.today} onLines={(ls) => { setCatOverride({}); setText((t) => [t.trim(), ...ls].filter(Boolean).join('\n')); clearErr(); }} />
              <div className="or-line"><span />o escríbelos, uno por línea<span /></div>
              <label className="sr-only" htmlFor="multi">Gastos, uno por línea</label>
              <textarea id="multi" className="input" value={text} onChange={(e) => { setText(e.target.value); setCatOverride({}); clearErr(); }}
                placeholder={'Súper Líder 45.990\nUber 6.500 solo Ana\nPizza 18.000 pagó Ana'} />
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
                          <span style={{ color: flag ? 'var(--warn-ink)' : undefined }}>{c?.name}{flag ? ' · toca el ícono para cambiarlo' : ''}</span>
                        </span>
                        <strong>{clp(it.amount)}</strong>
                      </div>
                    );
                  })}
                </div>
              )}
              {parsed.bad.length > 0 && <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>No encontré monto en: {parsed.bad.join(', ')}</div>}
              {summary}
            </div>
          ) : (
            <>
              <div className="amount-box">
                <label htmlFor="monto">¿Cuánto fue?</label>
                <div className={`amount-input ${total ? 'has' : ''}`}>
                  <span>$</span>
                  <input id="monto" inputMode="numeric" autoComplete="off" value={formatTyping(amount)} onChange={(e) => { setAmount(e.target.value); clearErr(); }} placeholder="0" style={{ width: `${Math.max(2, formatTyping(amount).length + 1)}ch` }} />
                </div>
                {accounts && (
                  <button type="button" className="acc-pill" onClick={() => setPanel('cuenta')} aria-label={`Cuenta: ${accounts.current.g.groupName}. Cambiar`}>
                    <span style={{ color: 'var(--muted)', fontWeight: 600 }}>en</span>
                    <span className="dot" style={{ background: accounts.current.color }} />{accounts.current.g.groupName}
                    <Icon name="down" size={14} stroke={2.4} />
                  </button>
                )}
              </div>

              <div className="what-row">
                <label className="sr-only" htmlFor="que">¿En qué fue?</label>
                <input id="que" value={note} onChange={(e) => setNote(e.target.value)} placeholder="¿En qué fue? Ej: pizza, uber" autoComplete="off" />
                <button type="button" className="cat-chip" onClick={() => setPanel('tipo')} aria-label={`Tipo de gasto: ${cat?.name ?? 'sin tipo'}. Cambiar`}
                  style={{ background: cat?.tint, color: cat?.color }}>
                  {cat && <Icon name={cat.icon} size={16} stroke={2.2} />}{cat?.short ?? 'Tipo'}
                </button>
              </div>
              {summary}
            </>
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

      {panel === 'cuenta' && accounts && (
        <Panel title="¿En qué cuenta?" onClose={() => setPanel(null)}>
          <div className="panel-list">
            {accounts.list.map((a) => {
              const on = a.g.groupId === accounts.current.g.groupId;
              const n = a.g.members.filter((m) => m.status === 'active').length;
              return (
                <button key={a.g.groupId} className="row click" aria-pressed={on} onClick={() => (on ? setPanel(null) : accounts.pick(a.g.groupId, carryNow()))}>
                  <AccTile acc={a} size={36} />
                  <span className="row-main"><strong>{a.g.groupName}</strong><span>{n} {n === 1 ? 'persona' : 'personas'}</span></span>
                  {on && <Icon name="check" size={18} stroke={2.6} />}
                </button>
              );
            })}
          </div>
        </Panel>
      )}

      {panel === 'tipo' && (
        <Panel title="Tipo de gasto" onClose={() => setPanel(null)}>
          <div className="cat-grid" role="group" aria-label="Tipo de gasto">
            {data.categories.map((c) => (
              <button key={c.id} className="cat-btn" aria-pressed={catId === c.id} onClick={() => { setCategoryId(c.id); setCatTouched(true); setPanel(null); }}
                style={{ borderColor: catId === c.id ? c.color : undefined, background: catId === c.id ? c.tint : undefined }}>
                <span style={{ color: c.color }}><Icon name={c.icon} size={22} /></span>{c.short}
              </button>
            ))}
          </div>
        </Panel>
      )}

      {panel === 'pago' && (
        <Panel title="¿Quién pagó?" onClose={() => setPanel(null)}>
          <div className="chips" style={{ flexWrap: 'wrap' }}>
            {formPeople.map((m) => (
              <button key={m.id} className="person-chip" aria-pressed={payerId === m.id} onClick={() => { setPayerId(m.id); setPanel(null); }}>
                <Avatar member={m} size="sm" />{name(m.id)}
              </button>
            ))}
          </div>
        </Panel>
      )}

      {panel === 'divide' && (
        <Panel title={isMulti ? '¿Entre quiénes se dividen?' : '¿Cómo se divide?'} onClose={() => setPanel(null)}>
          {!isMulti && (
            <div className="seg small" role="group" aria-label="Cómo se divide">
              <button aria-pressed={splitMode === 'equal'} onClick={() => { setSplitMode('equal'); clearErr(); }}>Partes iguales</button>
              <button aria-pressed={splitMode === 'amounts'} onClick={() => { setSplitMode('amounts'); clearErr(); }}>Montos distintos</button>
            </div>
          )}
          <div className="panel-list">
            {formPeople.map((m) => {
              const on = splitIds.includes(m.id);
              return (
                <div key={m.id} className="split-row">
                  <button type="button" className="check" aria-pressed={on} aria-label={(on ? 'Quitar a ' : 'Sumar a ') + name(m.id)} onClick={() => togglePerson(m.id)}>
                    {on && <Icon name="check" size={14} stroke={3} />}
                  </button>
                  <Avatar member={m} size="sm" />
                  <strong style={{ flex: 1, opacity: on ? 1 : 0.45 }}>{name(m.id)}</strong>
                  {!isMulti && splitMode === 'amounts' && on ? (
                    <span className="money">$<input inputMode="numeric" aria-label={`Monto de ${name(m.id)}`} value={formatTyping(drafts[m.id] ?? '')}
                      placeholder={total && splitIds.length ? formatTyping(String(Math.round(each))) : '0'}
                      onChange={(e) => { setDrafts((d) => ({ ...d, [m.id]: e.target.value })); clearErr(); }} /></span>
                  ) : !isMulti && on && total > 0 ? (
                    <strong style={{ fontSize: 14 }}>{clp(each)}</strong>
                  ) : null}
                </div>
              );
            })}
          </div>
          {!isMulti && splitMode === 'amounts' && (
            <>
              <div className="share-status" style={{ background: status.bg, color: status.fg }}><span>{status.txt}</span><strong>{status.v}</strong></div>
              {total > 0 && left > 0 && empties.length > 0 && (
                <button className="btn sm" style={{ alignSelf: 'flex-start', color: 'var(--accent)' }} onClick={() => setDrafts(Object.fromEntries(fillRemaining(total, entries).map((s) => [s.memberId, String(s.amount)])))}>
                  Repartir {clp(left)} entre {empties.length === 1 ? name(empties[0]) : `los ${empties.length} sin monto`}
                </button>
              )}
            </>
          )}
          {error && <div className="alert" role="alert">{error}</div>}
          <button className="btn link" style={{ alignSelf: 'flex-start' }} onClick={() => setSplitIds(active)}>Sumar a todos</button>
        </Panel>
      )}

      {panel === 'fecha' && (
        <Panel title="¿Cuándo fue?" onClose={() => setPanel(null)}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button className="chip" aria-pressed={date === nav.today} onClick={() => { setDate(nav.today); setPanel(null); }}>Hoy</button>
            <button className="chip" aria-pressed={date === yesterday} onClick={() => { setDate(yesterday); setPanel(null); }}>Ayer</button>
            <label className="sr-only" htmlFor="fecha">Otra fecha</label>
            <input id="fecha" type="date" className="input" style={{ height: 40, width: 'auto', borderRadius: 20 }} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </div>
        </Panel>
      )}
    </Sheet>
  );
}
