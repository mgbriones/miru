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

interface Store {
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
  return <ReadyStore initial={boot.data}>{children}</ReadyStore>;
}

function ReadyStore({ initial, children }: { initial: AppData; children: ReactNode }) {
  const [data, setData] = useState<AppData>(initial);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const saved = useRef<AppData>(initial);
  const queue = useRef<Promise<void>>(Promise.resolve());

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
    queue.current = queue.current
      .then(async () => saveChanges(await getDb(), prev, data))
      .catch((e: unknown) => {
        console.error('No se pudo guardar', e);
        show({ text: 'No se pudo guardar el último cambio. Recarga la página.' });
      });
  }, [data, show]);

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
    data,
    update,
    toast,
    notify: (text) => show({ text }),
    undo,
    dismissToast: () => setToast(null),
  }), [data, update, toast, show, undo]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}
