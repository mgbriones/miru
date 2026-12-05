import { useState, type FormEvent, type ReactNode } from 'react';
import { useStore } from '../data/store';
import { Icon } from './Icon';
import { InvitePanel } from './Invite';
import { Sheet } from './common';

/** Corre una acción del selector y muestra el error si falla. */
function useAccion() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const correr = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setError('');
    try {
      const e = await fn();
      if (e) setError(e);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, correr };
}

/**
 * Botón con el nombre del grupo. Al tocarlo abre "Tus grupos": cambiar de grupo, invitar gente al
 * actual, crear otro o unirse con una invitación. Solo existe con cuentas (modo remoto).
 */
export function GroupSwitcher({ className, children }: { className: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)} aria-haspopup="dialog">{children}</button>
      {open && <Grupos onClose={() => setOpen(false)} />}
    </>
  );
}

function Grupos({ onClose }: { onClose: () => void }) {
  const { data, notify, grupos } = useStore();
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const { busy, error, correr } = useAccion();
  if (!grupos) return null;

  const crear = (ev: FormEvent) => { ev.preventDefault(); if (nombre.trim()) void correr(() => grupos.nuevo(nombre.trim())); };
  const unirse = (ev: FormEvent) => {
    ev.preventDefault();
    const limpio = codigo.trim().split('/').pop() ?? ''; // acepta el enlace completo o solo el código
    if (limpio) void correr(() => grupos.unirse(limpio));
  };

  return (
    <Sheet title="Tus grupos" label="Tus grupos" onClose={onClose}>
      <div className="stack" style={{ gap: 18 }}>
        {error && <div className="alert" role="alert">{error}</div>}

        <div className="stack" style={{ gap: 6 }}>
          {grupos.lista.map((g) => {
            const actual = g.id === data.groupId;
            return (
              <button
                key={g.id}
                type="button"
                className="btn block"
                style={{ justifyContent: 'space-between', borderColor: actual ? 'var(--primary)' : undefined }}
                aria-current={actual ? 'true' : undefined}
                disabled={busy}
                onClick={() => (actual ? onClose() : void correr(() => grupos.cambiar(g.id)))}
              >
                <span>{g.name}</span>
                {actual && <Icon name="check" size={16} stroke={2.4} />}
              </button>
            );
          })}
        </div>

        <div className="stack" style={{ gap: 8 }}>
          <strong>Invitar a «{data.groupName}»</strong>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>Quien abra el enlace crea su cuenta y entra a este grupo. Vale 14 días.</span>
          <InvitePanel groupId={data.groupId} userId={data.profileId} notify={notify} />
        </div>

        <form className="stack" style={{ gap: 8 }} onSubmit={crear}>
          <label className="field">Crear otro grupo
            <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Viaje, pareja, oficina…" />
          </label>
          <button type="submit" className="btn" disabled={busy || !nombre.trim()}>Crear grupo</button>
        </form>

        <form className="stack" style={{ gap: 8 }} onSubmit={unirse}>
          <label className="field">Unirme con una invitación
            <input className="input" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Pega el enlace o el código" />
          </label>
          <button type="submit" className="btn" disabled={busy || !codigo.trim()}>Unirme</button>
        </form>
      </div>
    </Sheet>
  );
}
