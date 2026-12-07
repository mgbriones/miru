import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { LoginForm, type AuthActions } from '../../ui/screens/Login';
import { NuevaContrasena, SinGrupo } from '../../ui/screens/Onboarding';
import { InvitacionesRecibidas } from '../../ui/Invitaciones';
import type { AppData } from '../appData';
import { ReadyStore, type Backend } from '../store';
import { sb } from './client';
import { aceptarInvitacion, cambiarPersonaje, crearCuenta, crearGrupo, eliminarGrupo, esAdmin, loadData, misGrupos, miPerfil, saveChanges, suscribir, type GrupoResumen, type Usuario } from './repo';

const INVITE_KEY = 'miru:invitacion';
const GROUP_KEY = 'miru:grupo';
const AVISO_KEY = 'miru:aviso';

/** Traduce los errores más comunes de Supabase Auth. */
function traducir(msg: string): string {
  if (/invalid login credentials/i.test(msg)) return 'Correo o contraseña incorrectos.';
  if (/email not confirmed/i.test(msg)) return 'Falta confirmar tu correo. Revisa tu bandeja de entrada.';
  if (/rate limit|too many/i.test(msg)) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
  if (/password should be at least/i.test(msg)) return 'La contraseña es muy corta.';
  if (/already (been )?registered|already exists/i.test(msg)) return 'Ese correo ya lo usa otro usuario de Miru.';
  if (/should be different/i.test(msg)) return 'La clave nueva debe ser distinta de la actual.';
  if (/invalid.*email|unable to validate email/i.test(msg)) return 'Revisa el correo, parece incompleto.';
  return msg;
}

const volverA = () => window.location.origin + import.meta.env.BASE_URL;

/** Enlace de invitación: #/unirse/<código>. Se guarda para usarlo cuando la persona haya entrado. */
function capturarInvitacion() {
  const m = window.location.hash.match(/^#\/unirse\/([A-Za-z0-9]+)/);
  if (!m) return;
  sessionStorage.setItem(INVITE_KEY, m[1]);
  history.replaceState(null, '', window.location.pathname + window.location.search);
}

type Fase =
  | { t: 'cargando' }
  | { t: 'sin-grupo'; user: Usuario; aviso?: string }
  | { t: 'listo'; user: Usuario; datas: AppData[]; currentId: string; grupos: GrupoResumen[]; admin: boolean; carga: number }
  | { t: 'error'; mensaje: string };

/**
 * Modo remoto: cuentas reales con Supabase Auth y un grupo compartido en la base.
 * Pasa por login → (crear grupo o unirse) → app. Cada paso lo decide la sesión.
 */
export function RemoteProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [recuperando, setRecuperando] = useState(false);
  const [fase, setFase] = useState<Fase>({ t: 'cargando' });
  const userId = session?.user.id;
  const cargas = useRef(0);

  useEffect(() => {
    capturarInvitacion();
    const { data } = sb().auth.onAuthStateChange((evento, s) => {
      if (evento === 'PASSWORD_RECOVERY') setRecuperando(true);
      // Al cerrar sesión se descarta lo cargado: la próxima entrada (aunque sea la misma cuenta) lee de nuevo.
      if (!s) setFase({ t: 'cargando' });
      setSession(s);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  /** Deja a la persona en su grupo, o en la pantalla para crear uno o unirse. */
  const entrar = useCallback(async (id: string, aviso?: string) => {
    try {
      const user = await miPerfil(sb(), id);
      let error = aviso;
      const codigo = sessionStorage.getItem(INVITE_KEY);
      if (codigo) {
        sessionStorage.removeItem(INVITE_KEY);
        try {
          localStorage.setItem(GROUP_KEY, await aceptarInvitacion(sb(), codigo));
        } catch (e) {
          error = e instanceof Error ? e.message : 'No se pudo usar la invitación.';
        }
      }
      const grupos = await misGrupos(sb());
      if (!grupos.length) return setFase({ t: 'sin-grupo', user, aviso: error });
      const guardado = localStorage.getItem(GROUP_KEY);
      const grupo = grupos.find((g) => g.id === guardado) ?? grupos[0];
      localStorage.setItem(GROUP_KEY, grupo.id);
      // Se cargan todas las cuentas: Inicio, Gastos y Saldos las muestran juntas.
      const [datas, admin] = await Promise.all([Promise.all(grupos.map((g) => loadData(sb(), g.id, user))), esAdmin(sb())]);
      setFase({ t: 'listo', user, datas, currentId: grupo.id, grupos, admin, carga: ++cargas.current });
    } catch (e) {
      setFase({ t: 'error', mensaje: e instanceof Error ? e.message : String(e) });
    }
  }, []);

  useEffect(() => {
    if (session === undefined) return;
    if (userId) void entrar(userId);
  }, [userId, session === undefined, entrar]); // eslint-disable-line react-hooks/exhaustive-deps

  const auth = useMemo<AuthActions>(() => ({
    signIn: async (email, password) => {
      const { error } = await sb().auth.signInWithPassword({ email, password });
      return { error: error ? traducir(error.message) : undefined };
    },
    signUp: async (name, email, password) => {
      const { data, error } = await sb().auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: volverA() } });
      if (error) return { error: traducir(error.message) };
      // Con confirmación de correo, un correo ya registrado no da error: llega sin identidades.
      if (data.user && data.user.identities?.length === 0) return { error: 'Ese correo ya tiene una cuenta. Entra o recupera tu contraseña.' };
      return { confirmar: !data.session };
    },
    reset: async (email) => {
      const { error } = await sb().auth.resetPasswordForEmail(email, { redirectTo: volverA() });
      return { error: error ? traducir(error.message) : undefined };
    },
  }), []);

  const salir = useCallback(() => { void sb().auth.signOut(); }, []);

  const backend = useMemo<Backend | null>(() => {
    if (fase.t !== 'listo') return null;
    const { user, currentId, grupos, admin } = fase;
    /** Deja el grupo elegido como el abierto y vuelve a leer todo. */
    const abrir = async (hacer: () => Promise<string>) => {
      try {
        localStorage.setItem(GROUP_KEY, await hacer());
        await entrar(user.id);
      } catch (e) {
        return e instanceof Error ? e.message : 'Algo salió mal. Intenta de nuevo.';
      }
    };
    return {
      mode: 'remote',
      save: (prev, next) => saveChanges(sb(), prev, next),
      signOut: salir,
      reload: async () => {
        const gs = await misGrupos(sb());
        return Promise.all(gs.map((g) => loadData(sb(), g.id, user)));
      },
      subscribe: (alCambiar) => suscribir(sb(), currentId, alCambiar),
      onCurrent: (id) => localStorage.setItem(GROUP_KEY, id),
      perfil: {
        cambiarPersonaje: async (avatar) => {
          try { await cambiarPersonaje(sb(), user.id, avatar); } catch (e) { return e instanceof Error ? e.message : 'No se pudo guardar.'; }
        },
        cambiarCorreo: async (email) => {
          const { error } = await sb().auth.updateUser({ email }, { emailRedirectTo: volverA() });
          if (error) return traducir(error.message);
        },
        cambiarClave: async (actual, nueva) => {
          // Se confirma la clave actual antes de cambiarla, por si alguien encuentra la sesión abierta.
          const check = await sb().auth.signInWithPassword({ email: user.email, password: actual });
          if (check.error) return 'La clave actual no es correcta.';
          const { error } = await sb().auth.updateUser({ password: nueva });
          if (error) return traducir(error.message);
        },
      },
      grupos: {
        lista: grupos.map((g) => ({ id: g.id, name: g.name, mia: g.createdBy === user.id })),
        cambiar: (id) => abrir(async () => id),
        nuevo: (nombre) => abrir(() => crearGrupo(sb(), nombre)),
        unirse: (codigo) => abrir(() => aceptarInvitacion(sb(), codigo)),
        eliminar: async (id) => {
          try {
            await eliminarGrupo(sb(), id);
            const nombre = grupos.find((g) => g.id === id)?.name;
            if (nombre) sessionStorage.setItem(AVISO_KEY, `Eliminaste «${nombre}»`);
            // Si era la abierta, se abre otra (o, sin cuentas, la pantalla para crear una).
            if (localStorage.getItem(GROUP_KEY) === id) localStorage.removeItem(GROUP_KEY);
            await entrar(user.id);
          } catch (e) {
            return e instanceof Error ? e.message : 'No se pudo eliminar la cuenta.';
          }
        },
      },
      admin: admin
        ? { crearCuenta: ({ name, email, groupId }) => crearCuenta(sb(), { name, email, groupId, redirectTo: volverA() }) }
        : undefined,
    };
  }, [fase.t === 'listo' ? fase.carga : null, salir, entrar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al cerrar sesión, la sesión nueva empieza de cero.
  const antes = useRef(userId);
  useEffect(() => {
    if (antes.current && !userId) { sessionStorage.removeItem(INVITE_KEY); }
    antes.current = userId;
  }, [userId]);

  // Mientras se lee el grupo de esta cuenta (o queda el de una sesión anterior), no se muestra nada ajeno.
  const deOtraCuenta = fase.t !== 'cargando' && fase.t !== 'error' && fase.user.id !== userId;
  if (session === undefined || (session && (fase.t === 'cargando' || deOtraCuenta))) return <div className="boot">Cargando Miru…</div>;
  if (!session) return <LoginForm auth={auth} />;
  if (recuperando) {
    return (
      <NuevaContrasena onGuardar={async (password) => {
        const { error } = await sb().auth.updateUser({ password });
        if (error) return traducir(error.message);
        setRecuperando(false);
      }} />
    );
  }
  if (fase.t === 'error') return <div className="boot" role="alert">No se pudo abrir tu grupo: {fase.mensaje}</div>;
  if (fase.t === 'sin-grupo') {
    return (
      <SinGrupo
        nombre={fase.user.name}
        aviso={fase.aviso}
        onSalir={salir}
        invitaciones={
          <InvitacionesRecibidas
            userId={fase.user.id}
            onAceptada={async (grupo) => { localStorage.setItem(GROUP_KEY, grupo); await entrar(fase.user.id); }}
          />
        }
        onCrear={async (nombre) => { localStorage.setItem(GROUP_KEY, await crearGrupo(sb(), nombre)); await entrar(fase.user.id); }}
        onUnirse={async (codigo) => {
          try { localStorage.setItem(GROUP_KEY, await aceptarInvitacion(sb(), codigo)); } catch (e) { return e instanceof Error ? e.message : 'No se pudo usar la invitación.'; }
          await entrar(fase.user.id);
        }}
      />
    );
  }
  if (fase.t === 'listo' && backend) {
    return <ReadyStore key={fase.carga} initial={fase.datas} currentId={fase.currentId} backend={backend}>{children}</ReadyStore>;
  }
  return <div className="boot">Cargando Miru…</div>;
}
