import { useState } from 'react';
import { crearInvitacion } from '../data/supabase/repo';
import { sb } from '../data/supabase/client';

/** Crea un enlace para sumar a otra persona al grupo (vale 14 días) y lo deja listo para copiar o compartir. */
export function InvitePanel({ groupId, userId, notify }: { groupId: string; userId: string; notify: (text: string) => void }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const crear = async () => {
    setBusy(true);
    setError('');
    try {
      const code = await crearInvitacion(sb(), groupId, userId);
      setLink(`${window.location.origin}${import.meta.env.BASE_URL}#/unirse/${code}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la invitación');
    } finally {
      setBusy(false);
    }
  };
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      notify('Copiaste el enlace de invitación');
    } catch {
      notify('No se pudo copiar. Selecciona el enlace y cópialo a mano');
    }
  };
  const compartir = () => { void navigator.share({ title: 'Únete a mi grupo en Miru', url: link }).catch(() => undefined); };

  return (
    <div className="stack" style={{ gap: 8 }}>
      {error && <div className="alert" role="alert">{error}</div>}
      {link ? (
        <>
          <input className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Enlace de invitación" />
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn primary" style={{ flex: 1 }} onClick={copiar}>Copiar enlace</button>
            {typeof navigator.share === 'function' && <button className="btn" style={{ flex: 1 }} onClick={compartir}>Compartir</button>}
          </div>
        </>
      ) : (
        <button className="btn primary" onClick={crear} disabled={busy}>Crear enlace de invitación</button>
      )}
    </div>
  );
}
