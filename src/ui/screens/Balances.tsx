import { useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { clp, consolidate, formatTyping, settlement, toAmount, type PersonBalance } from '../../core';
import type { Nav } from '../../App';
import { newId } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTag, inScope, useAccounts, type Acc } from '../accounts';
import { Icon } from '../Icon';
import { TuMes } from '../BudgetCard';
import { Face, Sheet } from '../common';

/** Cuánto hay que deslizar una fila a la derecha para marcarla pagada. */
const SWIPE = 96;

/**
 * Saldos: lo más importante es quedar a mano. Arriba, el saldo neto (todo el historial, sumando las cuentas
 * que se ven) y debajo una sola lista con cada persona: verde si te debe, rojo si le debes. Una fila se marca
 * pagada deslizándola a la derecha o con su ✓; con "Seleccionar" se marcan varias a la vez. Tocar la fila
 * abre el detalle para anotar otro monto. Abajo, tu mes: lo gastado, tu parte y tu presupuesto.
 */
export function Balances({ nav }: { nav: Nav }) {
  const { updateGroup, notifyUndo } = useStore();
  const { accs, byId, multi } = useAccounts();
  const scope = inScope(accs, nav.acc);
  const all = consolidate(scope.map((a) => a.view));
  const people = all.filter((p) => p.total !== 0).sort((a, b) => Math.abs(b.total) - Math.abs(a.total));
  const even = all.filter((p) => p.total === 0);
  const owed = people.filter((p) => p.total > 0).reduce((t, p) => t + p.total, 0);
  const owe = -people.filter((p) => p.total < 0).reduce((t, p) => t + p.total, 0);
  const net = owed - owe;
  const [marking, setMarking] = useState<PersonBalance | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Record<string, boolean>>({});

  /** Anota los pagos (cada uno en una o varias cuentas) y ofrece deshacerlos todos juntos. */
  const register = (list: { p: PersonBalance; amount: number }[]) => {
    const made: { groupId: string; id: string }[] = [];
    for (const { p, amount } of list) {
      for (const x of settlement(p.parts, amount)) {
        const a = byId.get(x.groupId);
        if (!a) continue;
        const me = a.g.meId;
        const pay = { id: newId(), date: nav.today, fromId: x.toMe ? x.memberId : me, toId: x.toMe ? me : x.memberId, amount: x.amount };
        updateGroup(x.groupId, (d) => ({ ...d, payments: [pay, ...d.payments] }));
        made.push({ groupId: x.groupId, id: pay.id });
      }
    }
    let text: string;
    if (list.length === 1) {
      const { p, amount } = list[0];
      const who = p.total > 0 ? `${p.name} te pagó ${clp(amount)}` : `Le pagaste ${clp(amount)} a ${p.name}`;
      text = amount >= Math.abs(p.total) ? who : `${who} · quedan ${clp(Math.abs(p.total) - amount)}`;
    } else {
      text = `${list.length} saldos marcados como pagados`;
    }
    notifyUndo(text, () => {
      for (const m of made) updateGroup(m.groupId, (d) => ({ ...d, payments: d.payments.filter((x) => x.id !== m.id) }));
    });
    setMarking(null);
    setSelecting(false);
    setPicked({});
  };
  const settleAll = (p: PersonBalance) => register([{ p, amount: Math.abs(p.total) }]);

  const chosen = people.filter((p) => picked[p.key]);
  const chosenNet = chosen.reduce((t, p) => t + p.total, 0);
  const accLabel = (p: PersonBalance) => {
    const parts = p.parts.filter((x) => x.net !== 0);
    if (parts.length > 1) return `${parts.length} cuentas`;
    return multi ? byId.get(parts[0]?.groupId ?? '')?.g.groupName ?? '' : '';
  };
  const evenTxt = even.length ? (even.length <= 4 ? `Al día: ${even.map((p) => p.name).join(', ')}` : `${even.length} personas al día`) : '';

  return (
    <div className="grid-2">
      <div className="stack">
        <section className="card settle-card" aria-label="Quedar a mano">
          <div className="settle-sum">
            <div>
              <span className={net > 0 ? 'good' : net < 0 ? 'bad' : ''}>{net > 0 ? 'A tu favor' : net < 0 ? 'En contra' : 'Estás a mano con todos'}</span>
              {net !== 0 && <strong className={net > 0 ? 'good' : 'bad'}>{clp(Math.abs(net))}</strong>}
              {owed > 0 && owe > 0 && <small>Te deben <b className="good">{clp(owed)}</b> · Debes <b className="bad">{clp(owe)}</b></small>}
              {(owed > 0) !== (owe > 0) && <small>{owed > 0 ? 'Te deben' : 'Le debes a'} {people.length === 1 ? '1 persona' : `${people.length} personas`}</small>}
            </div>
            {people.length > 1 && (
              <button type="button" className={`btn sm settle-select${selecting ? ' on' : ''}`} onClick={() => { setSelecting((v) => !v); setPicked({}); }}>
                {selecting ? 'Listo' : 'Seleccionar'}
              </button>
            )}
          </div>

          {people.map((p) => (
            <SettleRow key={p.key} p={p} acc={accLabel(p)} selecting={selecting} picked={!!picked[p.key]}
              onPick={() => setPicked((o) => ({ ...o, [p.key]: !o[p.key] }))}
              onSettle={() => settleAll(p)} onOpen={() => setMarking(p)} />
          ))}

          <p className="settle-foot">
            {people.length
              ? (selecting ? 'Elige a quiénes ya les pagaste o te pagaron.' : 'Desliza a la derecha o toca ✓ para marcar pagado. Toca la fila para anotar otro monto.')
              : even.length ? 'Nada pendiente.' : 'Aún no hay gastos compartidos.'}
            {evenTxt && <span className="settle-even">{evenTxt}</span>}
          </p>
        </section>
      </div>

      <div className="stack">
        <TuMes today={nav.today} onMonthly={() => nav.go('mes')} />
      </div>

      {selecting && chosen.length > 0 && (
        <div className="bulk-bar" role="region" aria-label="Marcar varios">
          <span><strong>{chosen.length} {chosen.length === 1 ? 'persona' : 'personas'}</strong><small>{chosenNet >= 0 ? 'Recibes' : 'Pagas'} {clp(Math.abs(chosenNet))} en total</small></span>
          <button type="button" onClick={() => register(chosen.map((p) => ({ p, amount: Math.abs(p.total) })))}>Marcar pagados</button>
        </div>
      )}

      {marking && <MarkPayment p={marking} byId={byId} onConfirm={(v) => register([{ p: marking, amount: v }])} onClose={() => setMarking(null)} />}
    </div>
  );
}

/** Una persona en la lista: se desliza a la derecha para marcarla pagada (o con el ✓); tocarla abre el detalle. */
function SettleRow({ p, acc, selecting, picked, onPick, onSettle, onOpen }: {
  p: PersonBalance; acc: string; selecting: boolean; picked: boolean; onPick: () => void; onSettle: () => void; onOpen: () => void;
}) {
  const owesMe = p.total > 0;
  const cta = owesMe ? `${p.name} me pagó` : `Ya le pagué a ${p.name}`;
  const [dx, setDx] = useState(0);
  const drag = useRef<{ x: number; y: number; on: boolean } | null>(null);
  // Después de deslizar, el navegador igual dispara un clic sobre la fila: ese clic no abre el detalle.
  const swiped = useRef(false);

  const down = (e: RPointerEvent) => {
    if (selecting || (e.target as HTMLElement).closest('.settle-ok, .settle-check')) return;
    drag.current = { x: e.clientX, y: e.clientY, on: false };
  };
  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const mx = e.clientX - d.x, my = e.clientY - d.y;
    if (!d.on && Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) { d.on = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }
    if (d.on) setDx(Math.max(0, Math.min(180, mx)));
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    if (d.on) {
      swiped.current = true;
      setTimeout(() => { swiped.current = false; }, 300);
      if (dx >= SWIPE) onSettle();
    }
    setDx(0);
  };

  return (
    <div className="settle-row">
      <div className="settle-behind" aria-hidden="true"><Icon name="check" size={18} stroke={3} />{owesMe ? 'Me pagó' : 'Pagué'}</div>
      <div className={`settle-front${drag.current?.on ? ' dragging' : ''}`} style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDx(0); }}>
        {selecting && (
          <button type="button" className="settle-check" role="checkbox" aria-checked={picked} aria-label={`Elegir a ${p.name}`} onClick={onPick}>
            {picked && <Icon name="check" size={13} stroke={3.6} />}
          </button>
        )}
        <Face name={p.name} color={p.color} avatar={p.avatar} size="sm" />
        <button type="button" className="settle-who" onClick={() => { if (swiped.current) return; if (selecting) onPick(); else onOpen(); }} aria-label={`${p.name}: ${owesMe ? 'te debe' : 'le debes'} ${clp(Math.abs(p.total))}`}>
          <strong>{p.name}</strong>
          <span className={owesMe ? 'good' : 'bad'}>{owesMe ? 'Te debe' : 'Le debes'}{acc ? ` · ${acc}` : ''}</span>
        </button>
        <strong className={`settle-amt ${owesMe ? 'good' : 'bad'}`}>{clp(Math.abs(p.total))}</strong>
        {!selecting && (
          <button type="button" className="settle-ok" onClick={onSettle} aria-label={cta} title={cta}><Icon name="check" size={16} stroke={2.8} /></button>
        )}
      </div>
    </div>
  );
}

/** Panel para anotar un pago: todo lo que se debe u otro monto (lo demás queda pendiente). */
function MarkPayment({ p, byId, onConfirm, onClose }: { p: PersonBalance; byId: Map<string, Acc>; onConfirm: (amount: number) => void; onClose: () => void }) {
  const parts = p.parts.filter((x) => x.net !== 0);
  const accNames = parts.map((x) => byId.get(x.groupId)?.g.groupName ?? '');
  const total = Math.abs(p.total);
  const owesMe = p.total > 0;
  const [mode, setMode] = useState<'todo' | 'otro'>('todo');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const amount = mode === 'todo' ? total : toAmount(draft);

  const confirm = () => {
    if (!amount) return setError('Escribe cuánto fue.');
    if (amount > total) return setError(`Es más de lo que ${owesMe ? 'te debe' : 'le debes'} (${clp(total)}).`);
    onConfirm(amount);
  };

  return (
    <Sheet title={owesMe ? `¿${p.name} te pagó?` : `¿Le pagaste a ${p.name}?`} label="Anotar pago" onClose={onClose}>
      <div className="mark-who">
        <Face name={p.name} color={p.color} avatar={p.avatar} size="lg" />
        <span>{owesMe ? 'Te debe' : 'Le debes'} <strong>{clp(total)}</strong></span>
      </div>
      {parts.length > 1 && (
        <div className="settle-detail">
          {parts.map((x) => (
            <div key={x.groupId}><AccTag acc={byId.get(x.groupId)} /><span className={x.net > 0 ? 'good' : 'bad'}>{x.net > 0 ? 'te debe ' : 'le debes '}{clp(Math.abs(x.net))}</span></div>
          ))}
        </div>
      )}
      <div className="seg" role="group" aria-label="Monto">
        <button aria-pressed={mode === 'todo'} onClick={() => { setMode('todo'); setError(''); }}>Todo · {clp(total)}</button>
        <button aria-pressed={mode === 'otro'} onClick={() => { setMode('otro'); setError(''); }}>Otro monto</button>
      </div>
      {mode === 'otro' && (
        <label className="field">¿Cuánto?
          <span className="money-big">$<input inputMode="numeric" autoFocus value={formatTyping(draft)} onChange={(e) => { setDraft(e.target.value); setError(''); }} placeholder="0" /></span>
          <span className="hint">Queda pendiente el resto.</span>
        </label>
      )}
      <p className="mark-note"><Icon name="calendar" size={15} stroke={2.2} />Hoy · se anota en {accNames.join(' y ')}</p>
      {error && <div className="alert" role="alert">{error}</div>}
      <button className="btn cta block" onClick={confirm}>
        <Icon name="check" size={22} stroke={2.6} />Confirmar pago{amount ? ` de ${clp(amount)}` : ''}
      </button>
    </Sheet>
  );
}
