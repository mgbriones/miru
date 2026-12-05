import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Category, Expense, Id, Member, Payment } from '../core';
import { ME, seedCategories, seedExpenses, seedMembers, seedPayments } from './seed';

/**
 * Datos de la app. Por ahora viven en el navegador (localStorage).
 * Cuando se conecte Supabase, este módulo es el único que cambia: las pantallas usan useStore().
 */
export interface AppData {
  version: 1;
  session: { name: string; email: string } | null;
  meId: Id;
  groupName: string;
  members: Member[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
  theme: string;
  /** Presupuesto mensual personal (0 = sin definir). Solo lo ve su dueño. */
  budget: number;
  sample: boolean;
}

export interface Toast {
  id: number;
  text: string;
  undo?: Partial<AppData>;
}

const KEY = 'miru:v1';

export function initialData(): AppData {
  return {
    version: 1,
    session: null,
    meId: ME,
    groupName: 'Depto Ñuñoa',
    members: seedMembers,
    categories: seedCategories,
    expenses: seedExpenses,
    payments: seedPayments,
    theme: 'grafito',
    budget: 1200000,
    sample: true,
  };
}

function load(): AppData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as AppData;
      if (d.version === 1) return d;
    }
  } catch {
    // datos corruptos: se parte de cero
  }
  return initialData();
}

interface Store {
  data: AppData;
  /** Cambia los datos. Si se pasa `toast`, muestra un aviso; con `undoable`, el aviso ofrece Deshacer. */
  update: (fn: (d: AppData) => AppData, toast?: string, undoable?: boolean) => void;
  toast: Toast | null;
  notify: (text: string) => void;
  undo: () => void;
  dismissToast: () => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(load);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);

  const show = useCallback((t: Omit<Toast, 'id'>) => {
    window.clearTimeout(timer.current);
    setToast({ ...t, id: Date.now() });
    timer.current = window.setTimeout(() => setToast(null), t.undo ? 7000 : 3500);
  }, []);

  const update = useCallback<Store['update']>((fn, text, undoable) => {
    setData((prev) => {
      const next = fn(prev);
      if (text) {
        const undo = undoable
          ? (Object.fromEntries(
              (Object.keys(next) as (keyof AppData)[]).filter((k) => next[k] !== prev[k]).map((k) => [k, prev[k]]),
            ) as Partial<AppData>)
          : undefined;
        // el aviso se muestra después de calcular el estado, fuera del render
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

/** Id nuevo para filas creadas en el navegador. */
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
