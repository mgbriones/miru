import { useState } from 'react';
import { clp, longDay } from '../../core';
import type { Nav } from '../../App';
import { useStore } from '../../data/store';
import { Avatar, CatTile, Sheet, useNames } from '../common';
import { Icon } from '../Icon';

export function ExpenseDetail({ id, nav, onClose }: { id: string; nav: Nav; onClose: () => void }) {
  const { data, update } = useStore();
  const { name, byId, me } = useNames();
  const [askDelete, setAskDelete] = useState(false);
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
          <span>{cat?.name}{e.mode === 'amounts' ? ' · montos distintos' : ''} · {longDay(e.date)}</span>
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
          <button className="btn primary block" onClick={() => { onClose(); nav.openEdit(id); }}><Icon name="edit" size={16} />Editar</button>
        </div>
      )}
    </Sheet>
  );
}
