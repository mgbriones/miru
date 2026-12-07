import { useState } from 'react';
import { crearInvitacion } from '../data/supabase/repo';
import { sb } from '../data/supabase/client';

/** Crea un enlace para sumar a otra persona al grupo (vale 14 días) y lo deja listo para copiar o compartir. */
export function InvitePanel({ groupId, groupName, userId, notify }: { groupId: string; groupName?: string; userId: string; notify: (text: string) => void }) {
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
  // El mensaje que acompaña al enlace al compartirlo.
  const mensaje = `Te invito a ${groupName ? `«${groupName}»` : 'mi cuenta'} en Miru para dividir los gastos. Entra con este enlace (vale 14 días):`;
  const compartir = () => { void navigator.share({ title: 'Únete en Miru', text: mensaje, url: link }).catch(() => undefined); };
  const puedeCompartir = typeof navigator.share === 'function';
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${mensaje} ${link}`)}`;

  return (
    <div className="stack" style={{ gap: 8 }}>
      {error && <div className="alert" role="alert">{error}</div>}
      {link ? (
        <>
          <input className="input" readOnly value={link} onFocus={(e) => e.currentTarget.select()} aria-label="Enlace de invitación" />
          {/* En el celular, Compartir abre el menú del sistema (WhatsApp, Telegram, correo…). */}
          {puedeCompartir && <button className="btn primary big block" onClick={compartir}>Compartir enlace</button>}
          <div style={{ display: 'flex', gap: 8 }}>
            <a className="btn whatsapp" style={{ flex: 1 }} href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label="Enviar por WhatsApp">WhatsApp</a>
            <button className={puedeCompartir ? 'btn' : 'btn primary'} style={{ flex: 1 }} onClick={copiar}>Copiar</button>
          </div>
        </>
      ) : (
        <button className="btn primary" onClick={crear} disabled={busy}>Crear enlace de invitación</button>
      )}
    </div>
  );
}
