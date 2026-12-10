import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { clp } from '../core';
import { Splash } from '../ui/Splash';
import { initialData, type AppData } from './appData';

/** La base local (PGlite, varios MB) se carga solo en el modo local: con Supabase nunca se descarga. */
const localDb = async () => {
  const [{ getDb }, repo] = await Promise.all([import('./db/client'), import('./db/repo')]);
  return { db: await getDb(), ...repo };
};

/**
 * Estado de la app en memoria, respaldado por la base local (PGlite).
 * Cada cambio se aplica al instante en pantalla y se guarda en la base en segundo plano,
 * en orden y en una transacción. Cuando se conecte Supabase, cambia solo la capa db/.
 */
export interface Toast {
  id: number;
  text: string;
  /** Qué volver atrás al tocar Deshacer, y en qué cuenta. */
  undo?: { groupId: string; patch: Partial<AppData> };
  /** Deshacer a medida (por ejemplo, un pago anotado en varias cuentas a la vez). */
  undoFn?: () => void;
}

/** Dónde se guardan los datos: la base local del navegador o Supabase. */
export interface Backend {
  mode: 'local' | 'remote';
  save: (prev: AppData, next: AppData) => Promise<void>;
  /** Cierra la sesión. Sin esto (modo local), se limpia la sesión guardada. */
  signOut?: () => void;
  /** Vuelve a leer todas las cuentas (modo remoto), por ejemplo cuando otra persona hizo un cambio. */
  reload?: () => Promise<AppData[]>;
  /** Avisa cuando algo cambió en el servidor. Devuelve cómo dejar de escuchar. */
  subscribe?: (onChange: () => void) => () => void;
  /** Varios grupos por cuenta (modo remoto): la lista y cómo cambiar, crear otro o unirse. */
  grupos?: {
    /** `mia`: la creó esta persona, así que puede eliminarla. */
    lista: { id: string; name: string; mia: boolean }[];
    /** Vuelve a leer todo y deja abierta esa cuenta (por ejemplo, una recién aceptada). */
    cambiar: (id: string) => Promise<string | void>;
    nuevo: (nombre: string) => Promise<string | void>;
    unirse: (codigo: string) => Promise<string | void>;
    /** Elimina la cuenta con todo lo que tiene. Solo quien la creó. */
    eliminar: (id: string) => Promise<string | void>;
  };
  /** Recuerda la cuenta abierta para la próxima vez. */
  onCurrent?: (id: string) => void;
  /** Tu perfil (modo remoto): personaje, correo y clave. Cada uno devuelve un mensaje de error, o nada. */
  perfil?: {
    cambiarPersonaje: (avatar: string | null) => Promise<string | void>;
    /** Supabase manda un correo para confirmarlo; el correo cambia cuando se abre ese enlace. */
    cambiarCorreo: (email: string) => Promise<string | void>;
    cambiarClave: (actual: string, nueva: string) => Promise<string | void>;
  };
  /** Solo para administradores (modo remoto): crear cuentas para otras personas. */
  admin?: {
    /** Devuelve un mensaje de error, o nada si salió bien. */
    /** Con `groupId`, además la invita a esa cuenta. */
    crearCuenta: (p: { name: string; email: string; groupId?: string }) => Promise<string | void>;
  };
}

const localBackend: Backend = {
  mode: 'local',
  save: async (prev, next) => { const { db, saveChanges } = await localDb(); await saveChanges(db, prev, next); },
};

interface Store {
  mode: Backend['mode'];
  /** Selector de grupos; solo en modo remoto. */
  grupos: Backend['grupos'] | null;
  /** Editar tu perfil; null en modo local. */
  perfil: Backend['perfil'] | null;
  /** Herramientas de administrador; null si la persona no lo es. */
  admin: Backend['admin'] | null;
  signOut: () => void;
  /** Presupuesto mensual de la persona, el mismo para todas sus cuentas (0 = sin definir). */
  budget: number;
  setBudget: (amount: number) => void;
  /** La cuenta que se configura en Ajustes (y la que propone Agregar gasto). */
  data: AppData;
  /** Abre otra cuenta de las ya cargadas. */
  setCurrent: (groupId: string) => void;
  /** Paleta de colores: es de la persona en este dispositivo, no de una cuenta. */
  theme: string;
  setTheme: (id: string) => void;
  /** Todas las cuentas de la persona, la abierta incluida. */
  groups: AppData[];
  /** Cambia la cuenta abierta. Con `toast` muestra un aviso; con `undoable`, el aviso ofrece Deshacer. */
  update: (fn: (d: AppData) => AppData, toast?: string, undoable?: boolean) => void;
  /** Igual que update, pero en cualquier cuenta. */
  updateGroup: (groupId: string, fn: (d: AppData) => AppData, toast?: string, undoable?: boolean) => void;
  toast: Toast | null;
  notify: (text: string) => void;
  /** Aviso con Deshacer que corre `onUndo`. */
  notifyUndo: (text: string, onUndo: () => void) => void;
  undo: () => void;
  dismissToast: () => void;
}

const Ctx = createContext<Store | null>(null);

type Boot = { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: AppData };

export function StoreProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Boot>({ state: 'loading' });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { db, loadData, saveChanges } = await localDb();
        let data = await loadData(db);
        if (!data) {
          data = initialData();
          await saveChanges(db, null, data);
        }
        localStorage.removeItem('miru:v1'); // versión anterior, sin base de datos
        if (!cancelled) setBoot({ state: 'ready', data });
      } catch (e) {
        if (!cancelled) setBoot({ state: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (boot.state === 'loading') return <Splash text="Abriendo tus cuentas…" />;
  if (boot.state === 'error') return <div className="boot" role="alert">No se pudo abrir la base de datos local: {boot.message}</div>;
  return <ReadyStore initial={[boot.data]} currentId={boot.data.groupId} backend={localBackend}>{children}</ReadyStore>;
}

/**
 * Estado de la app una vez cargados los datos. Lo usan el modo local y el remoto.
 * Tiene todas las cuentas de la persona; cada una se guarda por separado cuando cambia.
 */
const THEME_KEY = 'miru:tema';

export function ReadyStore({ initial, currentId: firstId, backend, children }: { initial: AppData[]; currentId: string; backend: Backend; children: ReactNode }) {
  const [all, setAll] = useState<AppData[]>(initial);
  const [currentId, setCurrentId] = useState(firstId);
  const [themePref, setThemePref] = useState(() => localStorage.getItem(THEME_KEY));
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const saved = useRef<Map<string, AppData>>(new Map(initial.map((g) => [g.groupId, g])));
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const allRef = useRef(initial);
  const refreshTimer = useRef<number | undefined>(undefined);

  const show = useCallback((t: Omit<Toast, 'id'>) => {
    window.clearTimeout(timer.current);
    setToast({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), t.undo || t.undoFn ? 7000 : 3500);
  }, []);

  const replaceAll = useCallback((fresh: AppData[]) => {
    saved.current = new Map(fresh.map((g) => [g.groupId, g]));
    setAll(fresh);
  }, []);

  // Guarda en la base cada cuenta que cambió, una detrás de otra.
  useEffect(() => {
    for (const g of all) {
      const prev = saved.current.get(g.groupId);
      if (!prev || prev === g) continue;
      saved.current.set(g.groupId, g);
      pending.current += 1;
      queue.current = queue.current
        .then(() => backend.save(prev, g))
        .catch(async (e: unknown) => {
          console.error('No se pudo guardar', e);
          show({ text: 'No se pudo guardar el último cambio.' });
          // En remoto, lo que se ve debe ser lo que hay en el servidor: se vuelve a leer.
          if (backend.reload) {
            try { replaceAll(await backend.reload()); } catch (err) { console.error('No se pudo recargar', err); }
          }
        })
        .finally(() => { pending.current -= 1; });
    }
  }, [all, show, backend, replaceAll]);

  useEffect(() => { allRef.current = all; }, [all]);

  // Un aviso que dejó la carga anterior (por ejemplo, "Eliminaste «Casa»").
  useEffect(() => {
    const aviso = sessionStorage.getItem('miru:aviso');
    if (aviso) { sessionStorage.removeItem('miru:aviso'); show({ text: aviso }); }
  }, [show]);

  // Cambios hechos por otras personas: se recargan cuando no hay nada propio por guardar.
  useEffect(() => {
    const { reload, subscribe } = backend;
    if (!reload || !subscribe) return;
    const quiet = () => pending.current === 0 && allRef.current.every((g) => saved.current.get(g.groupId) === g);
    const run = async () => {
      if (!quiet()) { refreshTimer.current = window.setTimeout(run, 500); return; }
      try {
        const fresh = await reload();
        if (quiet()) replaceAll(fresh);
      } catch (e) { console.error('No se pudo actualizar', e); }
    };
    const off = subscribe(() => {
      window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(run, 400);
    });
    return () => { off(); window.clearTimeout(refreshTimer.current); };
  }, [backend, replaceAll]);

  const updateGroup = useCallback<Store['updateGroup']>((groupId, fn, text, undoable) => {
    setAll((list) => list.map((prev) => {
      if (prev.groupId !== groupId) return prev;
      const next = fn(prev);
      if (text) {
        const patch = undoable
          ? (Object.fromEntries(
              (Object.keys(next) as (keyof AppData)[]).filter((k) => next[k] !== prev[k]).map((k) => [k, prev[k]]),
            ) as Partial<AppData>)
          : undefined;
        queueMicrotask(() => show({ text, undo: patch ? { groupId, patch } : undefined }));
      }
      return next;
    }));
  }, [show]);

  const data = all.find((g) => g.groupId === currentId) ?? all[0];
  const update = useCallback<Store['update']>((fn, text, undoable) => updateGroup(data.groupId, fn, text, undoable), [updateGroup, data.groupId]);
  const setCurrent = useCallback((id: string) => {
    setCurrentId(id);
    backend.onCurrent?.(id);
  }, [backend]);
  // Al cambiar el personaje se vuelve a leer todo, para verlo en cada cuenta donde aparece la persona.
  const perfil = useMemo<Backend['perfil']>(() => backend.perfil && {
    ...backend.perfil,
    cambiarPersonaje: async (avatar) => {
      const fallo = await backend.perfil!.cambiarPersonaje(avatar);
      if (fallo) return fallo;
      if (backend.reload) {
        try { replaceAll(await backend.reload()); } catch (e) { console.error('No se pudo recargar', e); }
      }
    },
  }, [backend, replaceAll]);
  const setBudget = useCallback((amount: number) => {
    setAll((list) => list.map((g) => (g.budget === amount ? g : { ...g, budget: amount })));
    show({ text: amount ? 'Tu presupuesto quedó en ' + clp(amount) : 'Quitaste tu presupuesto' });
  }, [show]);
  const setTheme = useCallback((id: string) => {
    setThemePref(id);
    localStorage.setItem(THEME_KEY, id);
  }, []);
  // Antes la paleta era de cada cuenta: si la persona nunca eligió una, se usa la de la cuenta abierta.
  const theme = themePref ?? data.theme;

  const undo = useCallback(() => {
    if (toast?.undoFn) {
      toast.undoFn();
    } else if (toast?.undo) {
      const { groupId, patch } = toast.undo;
      setAll((list) => list.map((g) => (g.groupId === groupId ? { ...g, ...patch } : g)));
    } else return;
    window.clearTimeout(timer.current);
    setToast(null);
  }, [toast]);

  const value = useMemo<Store>(() => ({
    mode: backend.mode,
    grupos: backend.grupos ?? null,
    perfil: perfil ?? null,
    admin: backend.admin ?? null,
    signOut: backend.signOut ?? (() => update((d) => ({ ...d, session: null }))),
    data,
    setCurrent,
    budget: data.budget,
    setBudget,
    theme,
    setTheme,
    groups: all,
    update,
    updateGroup,
    toast,
    notify: (text) => show({ text }),
    notifyUndo: (text, onUndo) => show({ text, undoFn: onUndo }),
    undo,
    dismissToast: () => setToast(null),
  }), [perfil, data, setCurrent, setBudget, theme, setTheme, all, update, updateGroup, toast, show, undo, backend]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}
