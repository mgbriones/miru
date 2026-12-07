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
  /** Qué volver atrás al tocar Deshacer, y en qué cuenta. */
  undo?: { groupId: string; patch: Partial<AppData> };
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
  /** La cuenta abierta (la que usan Ajustes y Presupuesto). */
  data: AppData;
  /** Todas las cuentas de la persona, la abierta incluida. */
  groups: AppData[];
  /** Cambia la cuenta abierta. Con `toast` muestra un aviso; con `undoable`, el aviso ofrece Deshacer. */
  update: (fn: (d: AppData) => AppData, toast?: string, undoable?: boolean) => void;
  /** Igual que update, pero en cualquier cuenta. */
  updateGroup: (groupId: string, fn: (d: AppData) => AppData, toast?: string, undoable?: boolean) => void;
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
  return <ReadyStore initial={[boot.data]} currentId={boot.data.groupId} backend={localBackend}>{children}</ReadyStore>;
}

/**
 * Estado de la app una vez cargados los datos. Lo usan el modo local y el remoto.
 * Tiene todas las cuentas de la persona; cada una se guarda por separado cuando cambia.
 */
export function ReadyStore({ initial, currentId, backend, children }: { initial: AppData[]; currentId: string; backend: Backend; children: ReactNode }) {
  const [all, setAll] = useState<AppData[]>(initial);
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
    timer.current = window.setTimeout(() => setToast(null), t.undo ? 7000 : 3500);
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
  const update = useCallback<Store['update']>((fn, text, undoable) => updateGroup(currentId, fn, text, undoable), [updateGroup, currentId]);

  const undo = useCallback(() => {
    if (!toast?.undo) return;
    const { groupId, patch } = toast.undo;
    setAll((list) => list.map((g) => (g.groupId === groupId ? { ...g, ...patch } : g)));
    window.clearTimeout(timer.current);
    setToast(null);
  }, [toast]);

  const value = useMemo<Store>(() => ({
    mode: backend.mode,
    grupos: backend.grupos ?? null,
    admin: backend.admin ?? null,
    signOut: backend.signOut ?? (() => update((d) => ({ ...d, session: null }))),
    data,
    groups: all,
    update,
    updateGroup,
    toast,
    notify: (text) => show({ text }),
    undo,
    dismissToast: () => setToast(null),
  }), [data, all, update, updateGroup, toast, show, undo, backend]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}
