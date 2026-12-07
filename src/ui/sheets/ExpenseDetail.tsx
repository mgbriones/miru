import { useState } from 'react';
import { clp, longDay } from '../../core';
import type { Nav } from '../../App';
import { useStore } from '../../data/store';
import { AccTag, namesFor, useAccounts } from '../accounts';
import { Avatar, CatTile, Sheet } from '../common';
import { Icon } from '../Icon';

export function ExpenseDetail({ groupId, id, nav, onClose }: { groupId: string; id: string; nav: Nav; onClose: () => void }) {
  const { updateGroup } = useStore();
  const { byId: accById, multi } = useAccounts();
  const acc = accById.get(groupId);
  const [askDelete, setAskDelete] = useState(false);
  if (!acc) return null;
  const data = acc.g;
  const update = (fn: (d: typeof data) => typeof data, text?: string, undoable?: boolean) => updateGroup(groupId, fn, text, undoable);
  const { name, byId, me } = namesFor(data);
  const e = data.expenses.find((x) => x.id === id);
  if (!e) return null;
  const cat = data.categories.find((c) => c.id === e.categoryId);

  const remove = () => {
    update((d) => ({ ...d, expenses: d.expenses.filter((x) => x.id !== id) }), 'Gasto borrado', true);
    onClose();
  };

  return (
    <Sheet title="Detalle del gasto" label="Detalle del gasto" onClose={onClose}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <CatTile cat={cat} size={52} />
        <span className="row-main">
          <strong style={{ fontSize: 18 }}>{e.description}</strong>
          <span>{multi && <><AccTag acc={acc} />{' '}</>}{cat?.name}{e.mode === 'amounts' ? ' · montos distintos' : ''} · {longDay(e.date)}</span>
        </span>
        <strong style={{ fontSize: 22 }}>{clp(e.amount)}</strong>
      </div>
      <div className="card" style={{ background: 'var(--bg)', boxShadow: 'none' }}>
        <div className="row">
          <Avatar member={byId.get(e.payerId)} size="sm" />
          <span className="row-main"><strong>{name(e.payerId)} {e.payerId === me ? 'pagaste' : 'pagó'} todo</strong></span>
          <strong>{clp(e.amount)}</strong>
        </div>
        {e.shares.map((s) => (
          <div className="row" key={s.memberId}>
            <Avatar member={byId.get(s.memberId)} size="sm" />
            <span className="row-main">
              <strong>
                {s.memberId === e.payerId
                  ? (s.memberId === me ? 'Tu parte' : `Parte de ${name(s.memberId)}`)
                  : `${name(s.memberId)} ${s.memberId === me ? 'le debes' : 'le debe'} a ${e.payerId === me ? 'ti' : name(e.payerId)}`}
              </strong>
            </span>
            <strong>{clp(s.amount)}</strong>
          </div>
        ))}
      </div>
      {askDelete ? (
        <div className="stack" style={{ gap: 10, padding: 14, borderRadius: 16, background: 'var(--bad-bg)' }}>
          <strong>¿Borrar este gasto?</strong>
          <p style={{ fontSize: 14 }}>Los saldos se recalculan. Podrás deshacerlo unos segundos.</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn" onClick={() => setAskDelete(false)}>Cancelar</button>
            <button className="btn danger-fill block" onClick={remove}>Sí, borrar</button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn danger" onClick={() => setAskDelete(true)}><Icon name="trash" size={16} />Borrar</button>
          <button className="btn primary block" onClick={() => { onClose(); nav.openEdit(groupId, id); }}><Icon name="edit" size={16} />Editar</button>
        </div>
      )}
    </Sheet>
  );
}
