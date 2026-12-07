import { useEffect, useRef, type ReactNode } from 'react';
import { monthLabel, shiftMonth, type Category, type Member } from '../core';
import { useStore } from '../data/store';
import { Icon } from './Icon';
import { characterEmoji } from './characters';

/** El color de la persona, suave, de fondo para su personaje. */
const tint = (c?: string) => (c && /^#[0-9a-f]{6}$/i.test(c) ? c + '2e' : '#ecebe8');

/** La cara de una persona: su personaje si eligió uno, si no la inicial de su nombre sobre su color. */
export function Face({ name, color, avatar, size = '' }: { name?: string; color?: string; avatar?: string | null; size?: '' | 'sm' | 'lg' | 'xl' }) {
  const emoji = characterEmoji(avatar);
  return (
    <span className={`avatar ${size}${emoji ? ' has-emoji' : ''}`} style={{ background: emoji ? tint(color) : color ?? '#5e636b' }} aria-hidden="true">
      {emoji ?? (name ?? '?')[0].toUpperCase()}
    </span>
  );
}

export function Avatar({ member, size = '' }: { member?: Member; size?: '' | 'sm' | 'lg' | 'xl' }) {
  return <Face name={member?.name} color={member?.color} avatar={member?.avatar} size={size} />;
}

export function CatTile({ cat, size = 42 }: { cat?: Category; size?: number }) {
  return (
    <span className="icon-tile" style={{ background: cat?.tint ?? '#ecebe8', color: cat?.color ?? '#5e636b', width: size, height: size }}>
      <Icon name={cat?.icon ?? 'otros'} />
    </span>
  );
}

/** Nombre para mostrar: "Tú" para la persona actual. */
export function useNames() {
  const { data } = useStore();
  const byId = new Map(data.members.map((m) => [m.id, m]));
  const name = (id: string) => (id === data.meId ? 'Tú' : byId.get(id)?.name ?? 'Alguien');
  return { byId, name, me: data.meId };
}

export function MonthPicker({ month, today, onChange }: { month: string; today: string; onChange: (m: string) => void }) {
  const current = today.slice(0, 7);
  return (
    <div className="month" role="group" aria-label="Mes">
      <button className="arrow" onClick={() => onChange(shiftMonth(month, -1))} aria-label="Mes anterior"><Icon name="left" size={18} /></button>
      <button
        className={`label ${month !== current ? 'away' : ''}`}
        onClick={() => onChange(current)}
        title={month !== current ? 'Volver al mes actual' : 'Mes actual'}
      >
        {monthLabel(month)}
      </button>
      <button className="arrow" onClick={() => onChange(shiftMonth(month, 1))} aria-label="Mes siguiente"><Icon name="right" size={18} /></button>
    </div>
  );
}

export function Sheet({ title, onClose, children, label }: { title: ReactNode; onClose: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  // Solo al abrir: foco en el primer campo, Escape cierra y la página de fondo no se desplaza.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current();
    window.addEventListener('keydown', onKey);
    (ref.current?.querySelector<HTMLElement>('input, textarea') ?? ref.current?.querySelector<HTMLElement>('button'))?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} ref={ref}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Ring({ pct, color, children }: { pct: number; color: string; children?: ReactNode }) {
  const C = 2 * Math.PI * 50;
  const dash = (Math.min(100, Math.max(0, pct)) / 100) * C;
  return (
    <svg width="180" height="180" viewBox="0 0 120 120" role="img" aria-label={`${Math.round(pct)}% usado`}>
      <circle cx="60" cy="60" r="50" fill="none" stroke="#ebe9e2" strokeWidth="11" />
      <circle cx="60" cy="60" r="50" fill="none" stroke={color} strokeWidth="11" strokeLinecap="round" strokeDasharray={`${dash} ${C}`} transform="rotate(-90 60 60)" />
      {children}
    </svg>
  );
}
