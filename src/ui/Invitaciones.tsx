import { useCallback, useEffect, useState } from 'react';
import { sb } from '../data/supabase/client';
import {
  buscarUsuarios, cancelarInvitacion, invitacionesEnviadas, invitarAlGrupo, misInvitaciones, responderInvitacion, suscribirInvitaciones,
  type UsuarioEncontrado, type InvitacionEnviada, type InvitacionRecibida,
} from '../data/supabase/repo';
import { Icon } from './Icon';

const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');

/**
 * Sumar a alguien a la cuenta: solo personas con usuario en Miru. Se busca mientras se escribe, por parte
 * del nombre o el comienzo del correo, y se le envía una invitación que le aparece en su sesión.
 */
export function BuscarEInvitar({ groupId, notify }: { groupId: string; notify: (text: string) => void }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState<UsuarioEncontrado[] | null>(null);
  const [enviadas, setEnviadas] = useState<InvitacionEnviada[]>([]);
  const [buscando, setBuscando] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const q = texto.trim();

  const cargarEnviadas = useCallback(async () => {
    try { setEnviadas(await invitacionesEnviadas(sb(), groupId)); } catch { /* se reintenta en el próximo cambio */ }
  }, [groupId]);

  useEffect(() => {
    void cargarEnviadas();
    return suscribirInvitaciones(sb(), `grupo-${groupId}`, () => void cargarEnviadas());
  }, [groupId, cargarEnviadas]);

  // Busca un momento después de dejar de escribir; una respuesta vieja no pisa a una nueva.
  useEffect(() => {
    if (q.length < 3) return;
    let vigente = true;
    const t = window.setTimeout(async () => {
      setBuscando(true);
      try {
        const r = await buscarUsuarios(sb(), groupId, q);
        if (vigente) { setResultados(r); setError(''); }
      } catch (e) {
        if (vigente) setError(mensaje(e));
      } finally {
        if (vigente) setBuscando(false);
      }
    }, 300);
    return () => { vigente = false; window.clearTimeout(t); };
  }, [q, groupId]);

  const invitar = async (c: UsuarioEncontrado) => {
    setBusy(true);
    setError('');
    try {
      await invitarAlGrupo(sb(), groupId, c.id);
      notify(`Le enviamos la invitación a ${c.name}`);
      setResultados(null);
      setTexto('');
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
      <div style={{ position: 'relative' }}>
        <label className="sr-only" htmlFor="buscar-usuario">Buscar persona por nombre o correo</label>
        <span style={{ position: 'absolute', left: 13, top: 13, color: 'var(--faint)' }}><Icon name="search" size={18} /></span>
        <input id="buscar-usuario" className="input" style={{ height: 44, paddingLeft: 40 }} type="search" autoComplete="off"
          value={texto} onChange={(e) => { setTexto(e.target.value); setError(''); if (e.target.value.trim().length < 3) setResultados(null); }}
          placeholder="Buscar por nombre o correo" />
      </div>
      <p style={{ fontSize: 12, color: 'var(--faint)', marginTop: -4 }}>
        {q.length > 0 && q.length < 3 ? 'Escribe al menos 3 letras.' : 'La persona debe tener usuario en Miru. Le llegará una invitación para unirse a esta cuenta.'}
      </p>

      {q.length >= 3 && resultados?.length === 0 && !buscando && (
        <div className="notice" style={{ background: 'var(--warn-bg)', color: 'var(--warn-ink)' }}>
          Nadie coincide con «{q}». Si aún no tiene usuario, pídele que se registre en Miru.
        </div>
      )}
      {q.length >= 3 && resultados && resultados.length > 0 && (
        <div className="search-results" aria-live="polite">
          {resultados.map((r) => (
            <div key={r.id} className="row">
              <span className="avatar" style={{ background: r.color }} aria-hidden="true">{r.name[0]?.toUpperCase()}</span>
              <span className="row-main"><strong>{r.name}</strong><span>{r.email}</span></span>
              {r.isMember ? <span className="search-state">Ya está</span>
                : r.hasPending ? <span className="search-state">Invitada</span>
                : <button className="btn primary sm" disabled={busy} onClick={() => void invitar(r)}>Invitar</button>}
            </div>
          ))}
          {resultados.length === 6 && <div className="search-more">Hay más coincidencias: escribe un poco más.</div>}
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
