import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { sb } from '../data/supabase/client';
import {
  buscarCuenta, cancelarInvitacion, invitacionesEnviadas, invitarAlGrupo, misInvitaciones, responderInvitacion, suscribirInvitaciones,
  type CuentaEncontrada, type InvitacionEnviada, type InvitacionRecibida,
} from '../data/supabase/repo';
import { Icon } from './Icon';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');

/**
 * Sumar a alguien al grupo: solo personas con cuenta en Miru. Se busca por correo exacto y se le envía
 * una invitación, que le aparece en su sesión. Entra al grupo solo cuando la acepta.
 */
export function BuscarEInvitar({ groupId, notify }: { groupId: string; notify: (text: string) => void }) {
  const [email, setEmail] = useState('');
  const [resultado, setResultado] = useState<CuentaEncontrada | null | 'nadie'>(null);
  const [enviadas, setEnviadas] = useState<InvitacionEnviada[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const cargarEnviadas = useCallback(async () => {
    try { setEnviadas(await invitacionesEnviadas(sb(), groupId)); } catch { /* se reintenta en el próximo cambio */ }
  }, [groupId]);

  useEffect(() => {
    void cargarEnviadas();
    return suscribirInvitaciones(sb(), `grupo-${groupId}`, () => void cargarEnviadas());
  }, [groupId, cargarEnviadas]);

  const buscar = async (ev: FormEvent) => {
    ev.preventDefault();
    const correo = email.trim();
    if (!EMAIL.test(correo)) return setError('Escribe el correo completo de la persona.');
    setBusy(true);
    setError('');
    try {
      setResultado((await buscarCuenta(sb(), groupId, correo)) ?? 'nadie');
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setBusy(false);
    }
  };

  const invitar = async (c: CuentaEncontrada) => {
    setBusy(true);
    setError('');
    try {
      await invitarAlGrupo(sb(), groupId, c.id);
      notify(`Le enviamos la invitación a ${c.name}`);
      setResultado(null);
      setEmail('');
      void cargarEnviadas();
    } catch (e) {
      setError(mensaje(e));
    } finally {
      setBusy(false);
    }
  };

  const cancelar = async (i: InvitacionEnviada) => {
    try {
      await cancelarInvitacion(sb(), i.id);
      notify(`Cancelaste la invitación a ${i.name}`);
      void cargarEnviadas();
    } catch (e) {
      setError(mensaje(e));
    }
  };

  return (
    <div className="stack" style={{ gap: 10, marginTop: 8 }}>
      <form style={{ display: 'flex', gap: 8 }} onSubmit={buscar} noValidate>
        <label className="sr-only" htmlFor="buscar-correo">Correo de la persona</label>
        <input id="buscar-correo" className="input" style={{ height: 44 }} type="email" inputMode="email" autoComplete="off"
          value={email} onChange={(e) => { setEmail(e.target.value); setResultado(null); setError(''); }} placeholder="Su correo en Miru" />
        <button className="btn primary" type="submit" disabled={busy || !email.trim()}>Buscar</button>
      </form>
      <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: -4 }}>La persona debe tener usuario en Miru. Le llegará una invitación para unirse a esta cuenta.</p>

      {resultado === 'nadie' && (
        <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>
          No hay ningún usuario de Miru con ese correo. Pídele que se registre y vuelve a buscarla.
        </div>
      )}
      {resultado && resultado !== 'nadie' && (
        <div className="row" style={{ borderTop: 0, padding: 12, borderRadius: 14, background: 'var(--bg)' }}>
          <span className="avatar" style={{ background: resultado.color }} aria-hidden="true">{resultado.name[0]?.toUpperCase()}</span>
          <span className="row-main"><strong>{resultado.name}</strong><span>{email.trim()}</span></span>
          {resultado.isMember ? <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>Ya está en el grupo</span>
            : resultado.hasPending ? <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>Invitación pendiente</span>
            : <button className="btn primary sm" disabled={busy} onClick={() => void invitar(resultado)}>Invitar</button>}
        </div>
      )}
      {error && <div className="alert" role="alert">{error}</div>}

      {enviadas.length > 0 && (
        <div>
          <div className="card-sub" style={{ paddingTop: 6 }}>Esperando respuesta</div>
          {enviadas.map((i) => (
            <div className="row" key={i.id}>
              <span className="avatar sm" style={{ background: '#c9c7c0' }} aria-hidden="true">{i.name[0]?.toUpperCase()}</span>
              <span className="row-main"><strong style={{ fontSize: 14 }}>{i.name}</strong><span>{i.email}</span></span>
              <button className="btn sm" onClick={() => void cancelar(i)}>Cancelar</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Invitaciones que recibí. Aparecen al entrar y en tiempo real. Al aceptar, la app abre ese grupo.
 * `onAceptada` recibe el id del grupo; si devuelve un texto, es un error.
 */
export function InvitacionesRecibidas({ userId, onAceptada }: { userId: string; onAceptada: (groupId: string) => Promise<string | void> | void }) {
  const [lista, setLista] = useState<InvitacionRecibida[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    try { setLista(await misInvitaciones(sb())); } catch { /* se reintenta en el próximo cambio */ }
  }, []);

  useEffect(() => {
    void cargar();
    return suscribirInvitaciones(sb(), `para-${userId}`, () => void cargar());
  }, [userId, cargar]);

  const responder = async (i: InvitacionRecibida, aceptar: boolean) => {
    setBusy(i.id);
    setError('');
    try {
      const grupo = await responderInvitacion(sb(), i.id, aceptar);
      setLista((l) => l.filter((x) => x.id !== i.id));
      if (aceptar) {
        const fallo = await onAceptada(grupo);
        if (fallo) setError(fallo);
      }
    } catch (e) {
      setError(mensaje(e));
      void cargar();
    } finally {
      setBusy(null);
    }
  };

  if (!lista.length && !error) return null;
  return (
    <section className="stack" style={{ gap: 10 }} aria-label="Invitaciones">
      {lista.map((i) => (
        <div key={i.id} className="card" style={{ padding: '14px 16px', border: '2px solid var(--accent)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span className="icon-tile" style={{ background: 'var(--info-bg)', color: 'var(--accent)' }}><Icon name="person" /></span>
          <span className="row-main" style={{ minWidth: 180 }}>
            <strong>{i.invitedBy} te invitó a «{i.groupName}»</strong>
            <span>Si aceptas, compartirás los gastos de este grupo.</span>
          </span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button className="btn sm" disabled={busy === i.id} onClick={() => void responder(i, false)}>Rechazar</button>
            <button className="btn primary sm" disabled={busy === i.id} onClick={() => void responder(i, true)}>Aceptar</button>
          </span>
        </div>
      ))}
      {error && <div className="alert" role="alert">{error}</div>}
    </section>
  );
}
