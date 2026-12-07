import { useState, type FormEvent, type ReactNode } from 'react';
import { Icon } from '../Icon';

/** Marco de las pantallas de una sola tarjeta (después de entrar, antes de tener un grupo). */
function Marco({ title, sub, children }: { title: string; sub: string; children: ReactNode }) {
  return (
    <div className="auth">
      <main className="auth-main" style={{ flex: 1 }}>
        <div className="auth-form">
          <div className="brand" style={{ padding: 0 }}>
            <span className="brand-mark" style={{ width: 40, height: 40 }}><Icon name="logo" size={22} /></span>
            <strong style={{ fontSize: 17 }}>Miru</strong>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <h1>{title}</h1>
            <p style={{ color: 'var(--muted)' }}>{sub}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}

/** Primera vez: crear un grupo o unirse con el código que te pasaron. */
export function SinGrupo({ nombre, aviso, onCrear, onUnirse, onSalir, invitaciones }: {
  nombre: string;
  aviso?: string;
  /** Invitaciones recibidas dentro de la app, arriba de todo. */
  invitaciones?: ReactNode;
  onCrear: (nombre: string) => Promise<string | void>;
  onUnirse: (codigo: string) => Promise<string | void>;
  onSalir: () => void;
}) {
  const [grupo, setGrupo] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState(aviso ?? '');
  const [busy, setBusy] = useState(false);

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
  const crear = (ev: FormEvent) => { ev.preventDefault(); if (grupo.trim()) void correr(() => onCrear(grupo.trim())); };
  const unirse = (ev: FormEvent) => {
    ev.preventDefault();
    // Acepta el código solo o el enlace completo de la invitación.
    const limpio = codigo.trim().split('/').pop() ?? '';
    if (limpio) void correr(() => onUnirse(limpio));
  };

  return (
    <Marco title={`Hola, ${nombre.split(' ')[0]}`} sub="Para partir, crea tu grupo o únete al de alguien más.">
      {invitaciones}
      {error && <div className="alert" role="alert">{error}</div>}
      <form className="stack" style={{ gap: 12 }} onSubmit={crear}>
        <label className="field">Crear un grupo
          <input className="input" value={grupo} onChange={(e) => setGrupo(e.target.value)} placeholder="Depto, viaje, pareja…" />
        </label>
        <button type="submit" className="btn primary big block" disabled={busy || !grupo.trim()}>Crear grupo</button>
      </form>
      <form className="stack" style={{ gap: 12 }} onSubmit={unirse}>
        <label className="field">Tengo una invitación
          <input className="input" value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Pega el enlace o el código" />
        </label>
        <button type="submit" className="btn big block" disabled={busy || !codigo.trim()}>Unirme</button>
      </form>
      <button type="button" className="btn link" onClick={onSalir}>Cerrar sesión</button>
    </Marco>
  );
}

/** Llegaste desde el enlace del correo de recuperación: elige una contraseña nueva. */
export function NuevaContrasena({ onGuardar }: { onGuardar: (pass: string) => Promise<string | void> }) {
  const [pass, setPass] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (pass.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    setBusy(true);
    try {
      const e = await onGuardar(pass);
      if (e) setError(e);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Marco title="Elige una contraseña nueva" sub="Después entras directo a tu grupo.">
      <form className="stack" style={{ gap: 12 }} onSubmit={enviar}>
        <label className="field">Contraseña nueva
          <input className="input" type="password" autoComplete="new-password" value={pass} onChange={(e) => { setPass(e.target.value); setError(''); }} placeholder="Mínimo 8 caracteres" />
        </label>
        {error && <div className="alert" role="alert">{error}</div>}
        <button type="submit" className="btn primary big block" disabled={busy}>Guardar contraseña</button>
      </form>
    </Marco>
  );
}
