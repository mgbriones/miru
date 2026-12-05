import { useState, type FormEvent } from 'react';
import { useStore } from '../../data/store';
import { Icon } from '../Icon';

type Mode = 'login' | 'signup' | 'forgot' | 'sent' | 'confirm';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface AuthActions {
  signIn: (email: string, pass: string) => Promise<{ error?: string }>;
  signUp: (name: string, email: string, pass: string) => Promise<{ error?: string; confirmar?: boolean }>;
  reset: (email: string) => Promise<{ error?: string }>;
}

/**
 * Inicio de sesión del modo local (sin Supabase): acepta cualquier correo válido y guarda
 * la sesión en el navegador. Con Supabase se usa LoginForm con cuentas reales.
 */
export function Login() {
  const { data, update } = useStore();
  const meName = data.members.find((m) => m.id === data.meId)?.name ?? 'Tú';
  const enter = (n: string, e: string, text: string) =>
    update((d) => ({
      ...d,
      session: { name: n, email: e },
      members: d.members.map((m) => (m.id === d.meId ? { ...m, name: n } : m)),
    }), text);
  const auth: AuthActions = {
    signIn: async (email) => { enter(meName, email, `Hola, ${meName}`); return {}; },
    signUp: async (name, email) => { enter(name, email, `Listo, ${name.split(' ')[0]}. Tu cuenta está creada`); return {}; },
    reset: async () => ({}),
  };
  return <LoginForm auth={auth} />;
}

export function LoginForm({ auth, aviso }: { auth: AuthActions; aviso?: string }) {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState(aviso ?? '');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);

  const emailOk = EMAIL.test(email.trim());

  const switchMode = (m: Mode) => { setMode(m); setError(''); setTried(false); };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setTried(true);
    if (busy) return;
    const run = async <T extends { error?: string }>(fn: () => Promise<T>): Promise<T | null> => {
      setBusy(true);
      try {
        const r = await fn();
        if (r.error) { setError(r.error); return null; }
        setError('');
        return r;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.');
        return null;
      } finally {
        setBusy(false);
      }
    };
    if (mode === 'signup') {
      if (!name.trim()) return setError('Escribe tu nombre.');
      if (!emailOk) return setError('Revisa el correo, parece incompleto.');
      if (pass.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
      const r = await run(() => auth.signUp(name.trim(), email.trim(), pass));
      if (r?.confirmar) setMode('confirm');
      return;
    }
    if (mode === 'forgot') {
      if (!emailOk) return setError('Escribe el correo con que te registraste.');
      if (await run(() => auth.reset(email.trim()))) setMode('sent');
      return;
    }
    if (!emailOk) return setError('Revisa el correo, parece incompleto.');
    if (!pass) return setError('Escribe tu contraseña.');
    await run(() => auth.signIn(email.trim(), pass));
  };

  const title = { login: 'Hola de nuevo', signup: 'Crea tu cuenta', forgot: 'Recupera tu contraseña', sent: 'Revisa tu correo', confirm: 'Confirma tu correo' }[mode];
  const sub = {
    login: 'Entra para ver los gastos de tu grupo.',
    signup: 'Es gratis. Después invitas a tu grupo con un enlace.',
    forgot: 'Escribe tu correo y te mandamos un enlace para crear una nueva.',
    sent: 'Te mandamos el enlace para cambiar tu contraseña.',
    confirm: 'Falta un paso para activar tu cuenta.',
  }[mode];

  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="brand" style={{ padding: 0 }}>
          <span className="brand-mark" style={{ background: 'rgba(255,255,255,0.14)', width: 40, height: 40 }}><Icon name="logo" size={22} /></span>
          <strong style={{ fontSize: 18 }}>Miru</strong>
        </div>
        <div className="stack" style={{ gap: 28 }}>
          <h2>Las cuentas claras con tu depto, pareja o amigos.</h2>
          <div className="perks">
            {['Anota un gasto en segundos', 'Divide en partes iguales o en montos distintos', 'Ve quién le debe a quién cada mes'].map((p) => (
              <div key={p}><i><Icon name="check" size={16} stroke={2.4} /></i>{p}</div>
            ))}
          </div>
        </div>
        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>Tu presupuesto personal solo lo ves tú.</span>
      </aside>

      <main className="auth-main">
        <form className="auth-form" onSubmit={submit} noValidate>
          <div className="brand mobile-brand" style={{ padding: 0 }}>
            <span className="brand-mark" style={{ width: 40, height: 40 }}><Icon name="logo" size={22} /></span>
            <strong style={{ fontSize: 17 }}>Miru</strong>
          </div>
          <div className="stack" style={{ gap: 6 }}>
            <h1>{title}</h1>
            <p style={{ color: 'var(--muted)' }}>{sub}</p>
          </div>

          {(mode === 'login' || mode === 'signup') && (
            <>
              <div className="seg" role="group" aria-label="Entrar o crear cuenta" style={{ background: 'rgba(22,23,27,0.06)' }}>
                <button type="button" aria-pressed={mode === 'login'} onClick={() => switchMode('login')}>Entrar</button>
                <button type="button" aria-pressed={mode === 'signup'} onClick={() => switchMode('signup')}>Crear cuenta</button>
              </div>
              {mode === 'signup' && (
                <label className="field">Tu nombre
                  <input className="input" autoComplete="name" value={name} onChange={(e) => { setName(e.target.value); setError(''); }} placeholder="Como te verán en el grupo" />
                </label>
              )}
              <label className="field">Correo
                <input className={`input ${tried && !emailOk ? 'bad' : ''}`} type="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="nombre@correo.cl" />
              </label>
              <div className="field">
                <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label htmlFor="pass">Contraseña</label>
                  {mode === 'login' && <button type="button" className="btn link" style={{ height: 'auto', padding: 0, fontSize: 13 }} onClick={() => switchMode('forgot')}>¿La olvidaste?</button>}
                </span>
                <div className="pass-wrap">
                  <input id="pass" className={`input ${tried && pass.length < (mode === 'signup' ? 8 : 1) ? 'bad' : ''}`} type={show ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={pass} onChange={(e) => { setPass(e.target.value); setError(''); }} placeholder={mode === 'signup' ? 'Mínimo 8 caracteres' : 'Tu contraseña'} />
                  <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Ocultar' : 'Mostrar'}</button>
                </div>
              </div>
              {error && <div className="alert" role="alert">{error}</div>}
              <button type="submit" className="btn primary big block" disabled={busy}>{mode === 'signup' ? 'Crear cuenta' : 'Entrar'}</button>
              {mode === 'signup' && <p style={{ fontSize: 12, color: 'var(--faint)', textAlign: 'center', marginTop: -6 }}>Al crear tu cuenta aceptas los Términos y la Política de privacidad.</p>}
            </>
          )}

          {mode === 'forgot' && (
            <>
              <label className="field">Correo
                <input className={`input ${tried && !emailOk ? 'bad' : ''}`} type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setError(''); }} placeholder="nombre@correo.cl" />
              </label>
              {error && <div className="alert" role="alert">{error}</div>}
              <button type="submit" className="btn primary big block" disabled={busy}>Enviar enlace</button>
              <button type="button" className="btn link" onClick={() => switchMode('login')}>Volver a iniciar sesión</button>
            </>
          )}

          {mode === 'confirm' && (
            <>
              <div className="notice" style={{ background: 'var(--good-bg)', color: 'var(--good-ink)', justifyContent: 'flex-start', alignItems: 'flex-start' }}>
                <span className="avatar sm" style={{ background: 'var(--good)' }}><Icon name="check" size={14} stroke={2.4} /></span>
                <span>Te mandamos un correo a <strong>{email}</strong>. Toca el enlace para activar tu cuenta y vuelve a entrar. Revisa también la carpeta de spam.</span>
              </div>
              <button type="button" className="btn primary big block" onClick={() => { setPass(''); switchMode('login'); }}>Ir a iniciar sesión</button>
            </>
          )}

          {mode === 'sent' && (
            <>
              <div className="notice" style={{ background: 'var(--good-bg)', color: 'var(--good-ink)', justifyContent: 'flex-start', alignItems: 'flex-start' }}>
                <span className="avatar sm" style={{ background: 'var(--good)' }}><Icon name="check" size={14} stroke={2.4} /></span>
                <span>Si hay una cuenta con <strong>{email}</strong>, te llegará un correo en unos minutos. Revisa también la carpeta de spam.</span>
              </div>
              <button type="button" className="btn primary big block" onClick={() => { setPass(''); switchMode('login'); }}>Volver a iniciar sesión</button>
            </>
          )}
        </form>
      </main>
    </div>
  );
}
