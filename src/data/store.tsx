import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { initialData, type AppData } from './appData';
import { getDb } from './db/client';
import { loadData, saveChanges } from './db/repo';

/**
 * Estado de la app en memoria, respaldado por la base local (PGlite).
 * Cada cambio se aplica al instante en pantalla y se guarda en la base en segundo plano,
 * en orden y en una transacción. Cuando se conecte Supabase, cambia solo la capa db/.
 */
export interface Toast {
  id: number;
  text: string;
  undo?: Partial<AppData>;
}

/** Dónde se guardan los datos: la base local del navegador o Supabase. */
export interface Backend {
  mode: 'local' | 'remote';
  save: (prev: AppData, next: AppData) => Promise<void>;
  /** Cierra la sesión. Sin esto (modo local), se limpia la sesión guardada. */
  signOut?: () => void;
  /** Vuelve a leer el grupo (modo remoto), por ejemplo cuando otra persona hizo un cambio. */
  reload?: () => Promise<AppData>;
  /** Avisa cuando algo cambió en el servidor. Devuelve cómo dejar de escuchar. */
  subscribe?: (onChange: () => void) => () => void;
  /** Varios grupos por cuenta (modo remoto): la lista y cómo cambiar, crear otro o unirse. */
  grupos?: {
    lista: { id: string; name: string }[];
    cambiar: (id: string) => Promise<string | void>;
    nuevo: (nombre: string) => Promise<string | void>;
    unirse: (codigo: string) => Promise<string | void>;
  };
  /** Solo para administradores (modo remoto): crear cuentas para otras personas. */
  admin?: {
    /** Devuelve un mensaje de error, o nada si salió bien. */
    crearCuenta: (p: { name: string; email: string; invitarAlGrupo: boolean }) => Promise<string | void>;
  };
}

const localBackend: Backend = {
  mode: 'local',
  save: async (prev, next) => saveChanges(await getDb(), prev, next),
};

interface Store {
  mode: Backend['mode'];
  /** Selector de grupos; solo en modo remoto. */
  grupos: Backend['grupos'] | null;
  /** Herramientas de administrador; null si la persona no lo es. */
  admin: Backend['admin'] | null;
  signOut: () => void;
  data: AppData;
  /** Cambia los datos. Con `toast` muestra un aviso; con `undoable`, el aviso ofrece Deshacer. */
  update: (fn: (d: AppData) => AppData, toast?: string, undoable?: boolean) => void;
  toast: Toast | null;
  notify: (text: string) => void;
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
        const db = await getDb();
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

  if (boot.state === 'loading') return <div className="boot">Cargando Miru…</div>;
  if (boot.state === 'error') return <div className="boot" role="alert">No se pudo abrir la base de datos local: {boot.message}</div>;
  return <ReadyStore initial={boot.data} backend={localBackend}>{children}</ReadyStore>;
}

/** Estado de la app una vez cargados los datos. Lo usan el modo local y el remoto. */
export function ReadyStore({ initial, backend, children }: { initial: AppData; backend: Backend; children: ReactNode }) {
  const [data, setData] = useState<AppData>(initial);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const saved = useRef<AppData>(initial);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const dataRef = useRef(initial);
  const refreshTimer = useRef<number | undefined>(undefined);

  const show = useCallback((t: Omit<Toast, 'id'>) => {
    window.clearTimeout(timer.current);
    setToast({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), t.undo ? 7000 : 3500);
  }, []);

  // Guarda en la base cada cambio, uno detrás de otro.
  useEffect(() => {
    if (data === saved.current) return;
    const prev = saved.current;
    saved.current = data;
    pending.current += 1;
    queue.current = queue.current
      .then(() => backend.save(prev, data))
      .catch(async (e: unknown) => {
        console.error('No se pudo guardar', e);
        show({ text: 'No se pudo guardar el último cambio.' });
        // En remoto, lo que se ve debe ser lo que hay en el servidor: se vuelve a leer.
        if (backend.reload) {
          try {
            const fresh = await backend.reload();
            saved.current = fresh;
            setData(fresh);
          } catch (err) { console.error('No se pudo recargar', err); }
        }
      })
      .finally(() => { pending.current -= 1; });
  }, [data, show, backend]);

  useEffect(() => { dataRef.current = data; }, [data]);

  // Cambios hechos por otras personas: se recargan cuando no hay nada propio por guardar.
  useEffect(() => {
    const { reload, subscribe } = backend;
    if (!reload || !subscribe) return;
    const quiet = () => pending.current === 0 && dataRef.current === saved.current;
    const run = async () => {
      if (!quiet()) { refreshTimer.current = window.setTimeout(run, 500); return; }
      try {
        const fresh = await reload();
        if (quiet()) { saved.current = fresh; setData(fresh); }
      } catch (e) { console.error('No se pudo actualizar', e); }
    };
    const off = subscribe(() => {
      window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(run, 400);
    });
    return () => { off(); window.clearTimeout(refreshTimer.current); };
  }, [backend]);

  const update = useCallback<Store['update']>((fn, text, undoable) => {
    setData((prev) => {
      const next = fn(prev);
      if (text) {
        const undo = undoable
          ? (Object.fromEntries(
              (Object.keys(next) as (keyof AppData)[]).filter((k) => next[k] !== prev[k]).map((k) => [k, prev[k]]),
            ) as Partial<AppData>)
          : undefined;
        queueMicrotask(() => show({ text, undo }));
      }
      return next;
    });
  }, [show]);

  const undo = useCallback(() => {
    if (!toast?.undo) return;
    const patch = toast.undo;
    setData((d) => ({ ...d, ...patch }));
    window.clearTimeout(timer.current);
    setToast(null);
  }, [toast]);

  const value = useMemo<Store>(() => ({
    mode: backend.mode,
    grupos: backend.grupos ?? null,
    admin: backend.admin ?? null,
    signOut: backend.signOut ?? (() => setData((d) => ({ ...d, session: null }))),
    data,
    update,
    toast,
    notify: (text) => show({ text }),
    undo,
    dismissToast: () => setToast(null),
  }), [data, update, toast, show, undo, backend]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}
