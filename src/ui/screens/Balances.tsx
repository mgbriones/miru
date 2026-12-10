import { useState } from 'react';
import { clp, consolidate, formatTyping, settlement, toAmount, type PersonBalance } from '../../core';
import type { Nav } from '../../App';
import { newId } from '../../data/appData';
import { useStore } from '../../data/store';
import { AccTag, inScope, useAccounts } from '../accounts';
import { Icon } from '../Icon';
import { TuMes } from '../BudgetCard';
import { Face, Sheet } from '../common';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * Saldos: lo más importante es quedar a mano. Arriba, cuánto te deben y cuánto debes (todo el historial,
 * sumando las cuentas que se ven). Al centro, por cobrar y por pagar, cada persona con su botón para
 * anotar que te pagó o que le pagaste. Abajo, tu mes: lo gastado, tu parte y tu presupuesto.
 */
export function Balances({ nav }: { nav: Nav }) {
  const { updateGroup, notifyUndo } = useStore();
  const { accs, byId, multi } = useAccounts();
  const scope = inScope(accs, nav.acc);
  const people = consolidate(scope.map((a) => a.view)).filter((p) => p.total !== 0);
  const cobrar = people.filter((p) => p.total > 0);
  const pagar = people.filter((p) => p.total < 0);
  const owed = cobrar.reduce((t, p) => t + p.total, 0);
  const owe = -pagar.reduce((t, p) => t + p.total, 0);
  const net = owed - owe;
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [marking, setMarking] = useState<PersonBalance | null>(null);

  /** Anota el pago (en una o varias cuentas) y ofrece deshacerlo. */
  const register = (p: PersonBalance, amount: number) => {
    const made: { groupId: string; id: string }[] = [];
    for (const x of settlement(p.parts, amount)) {
      const a = byId.get(x.groupId);
      if (!a) continue;
      const me = a.g.meId;
      const pay = { id: newId(), date: nav.today, fromId: x.toMe ? x.memberId : me, toId: x.toMe ? me : x.memberId, amount: x.amount };
      updateGroup(x.groupId, (d) => ({ ...d, payments: [pay, ...d.payments] }));
      made.push({ groupId: x.groupId, id: pay.id });
    }
    const full = amount >= Math.abs(p.total);
    const who = p.total > 0 ? `${p.name} te pagó ${clp(amount)}` : `Le pagaste ${clp(amount)} a ${p.name}`;
    notifyUndo(full ? who : `${who} · quedan ${clp(Math.abs(p.total) - amount)}`, () => {
      for (const m of made) updateGroup(m.groupId, (d) => ({ ...d, payments: d.payments.filter((x) => x.id !== m.id) }));
    });
    setMarking(null);
  };

  const row = (p: PersonBalance) => {
    const parts = p.parts.filter((x) => x.net !== 0);
    const many = parts.length > 1;
    const isOpen = many && !!open[p.key];
    const owesMe = p.total > 0;
    return (
      <div key={p.key} className="settle-person">
        <div className="settle-top">
          <Face name={p.name} color={p.color} avatar={p.avatar} />
          <button type="button" className="settle-name" onClick={() => many && setOpen((o) => ({ ...o, [p.key]: !o[p.key] }))} aria-expanded={many ? isOpen : undefined}>
            <strong>{p.name}</strong>
            <span>{many ? `Neto de ${parts.length} cuentas · ${isOpen ? 'ocultar' : 'ver detalle'}` : multi ? byId.get(parts[0].groupId)?.g.groupName : owesMe ? 'Te debe' : 'Le debes'}</span>
          </button>
          <strong className={owesMe ? 'good' : 'bad'}>{clp(Math.abs(p.total))}</strong>
        </div>
        {isOpen && (
          <div className="settle-detail">
            {parts.map((x) => (
              <div key={x.groupId}><AccTag acc={byId.get(x.groupId)} /><span className={x.net > 0 ? 'good' : 'bad'}>{x.net > 0 ? 'te debe ' : 'le debes '}{clp(Math.abs(x.net))}</span></div>
            ))}
          </div>
        )}
        <button type="button" className={`btn sm settle-mark ${owesMe ? 'in' : 'out'}`} onClick={() => setMarking(p)}>
          <Icon name="check" size={15} stroke={2.8} />{owesMe ? `${p.name} me pagó` : 'Ya le pagué'}
        </button>
      </div>
    );
  };

  return (
    <div className="grid-2">
      <div className="stack">
        <section className="card pad" aria-label="Resumen de saldos">
          <div className="owe-split">
            <div>
              <span className="good">Te deben</span>
              <strong className="good">{clp(owed)}</strong>
              <small>{cobrar.length ? plural(cobrar.length, 'persona', 'personas') : 'Nadie'}</small>
            </div>
            <div>
              <span className="bad">Debes</span>
              <strong className="bad">{clp(owe)}</strong>
              <small>{pagar.length ? 'a ' + plural(pagar.length, 'persona', 'personas') : 'A nadie'}</small>
            </div>
          </div>
          <div className={`owe-net ${net > 0 ? 'good' : net < 0 ? 'bad' : ''}`}>
            <span>{net > 0 ? 'A tu favor, sumando todo' : net < 0 ? 'En contra, sumando todo' : 'Estás a mano con todos'}</span>
            {net !== 0 && <strong>{clp(Math.abs(net))}</strong>}
          </div>
        </section>

        {cobrar.length > 0 && (
          <section aria-label="Por cobrar">
            <div className="settle-head"><h2>Por cobrar</h2><span>Toca cuando te paguen</span></div>
            <div className="card">{cobrar.map(row)}</div>
          </section>
        )}
        {pagar.length > 0 && (
          <section aria-label="Por pagar">
            <div className="settle-head"><h2>Por pagar</h2><span>Toca cuando pagues</span></div>
            <div className="card">{pagar.map(row)}</div>
          </section>
        )}
      </div>

      <div className="stack">
        <TuMes today={nav.today} onMonthly={() => nav.go('mes')} />
      </div>

      {marking && <MarkPayment p={marking} accNames={marking.parts.filter((x) => x.net !== 0).map((x) => byId.get(x.groupId)?.g.groupName ?? '')} onConfirm={(v) => register(marking, v)} onClose={() => setMarking(null)} />}
    </div>
  );
}

/** Panel para anotar un pago: todo lo que se debe u otro monto (lo demás queda pendiente). */
function MarkPayment({ p, accNames, onConfirm, onClose }: { p: PersonBalance; accNames: string[]; onConfirm: (amount: number) => void; onClose: () => void }) {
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
