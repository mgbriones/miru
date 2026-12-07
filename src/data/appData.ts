import type { Category, Expense, Id, Member, Payment } from '../core';
import { GROUP_ID, ME, PROFILE_ID, seedCategories, seedExpenses, seedMembers, seedPayments } from './seed';

/** Todo lo que la app necesita en memoria. Se guarda en la base de datos (ver db/repo.ts). */
export interface AppData {
  groupId: Id;
  profileId: Id;
  /** Integrante del grupo que corresponde a la persona que usa la app. */
  meId: Id;
  session: { name: string; email: string } | null;
  groupName: string;
  theme: string;
  members: Member[];
  categories: Category[];
  expenses: Expense[];
  payments: Payment[];
  /** Presupuesto mensual personal, el mismo en todas las cuentas (0 = sin definir). Solo lo ve su dueño. */
  budget: number;
  sample: boolean;
}

export function initialData(): AppData {
  return {
    groupId: GROUP_ID,
    profileId: PROFILE_ID,
    meId: ME,
    session: null,
    groupName: 'Depto Ñuñoa',
    theme: 'grafito',
    members: seedMembers,
    categories: seedCategories,
    expenses: seedExpenses,
    payments: seedPayments,
    budget: 1200000,
    sample: true,
  };
}

/** Id nuevo (UUID), igual al que generaría Supabase. */
export const newId = (): Id => crypto.randomUUID();
