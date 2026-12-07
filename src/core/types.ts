// Modelo de dominio de Miru. Los montos son enteros en pesos chilenos (CLP no usa decimales).

export type Id = string;

export interface Member {
  id: Id;
  name: string;
  color: string;
  status: 'active' | 'archived';
  /** Cuenta de Miru de la persona (null si se agregó solo por nombre). Identifica a la misma persona en varios grupos. */
  profileId?: Id | null;
  /** Personaje que eligió la persona como imagen (clave, ej. "zorro"); sin él se muestra su inicial. */
  avatar?: string | null;
}

export interface Category {
  id: Id;
  name: string;
  short: string;
  icon: IconKey;
  color: string;
  tint: string;
}

export interface Share {
  memberId: Id;
  amount: number;
}

export interface Expense {
  id: Id;
  date: string; // AAAA-MM-DD
  description: string;
  categoryId: Id;
  amount: number;
  payerId: Id;
  mode: 'equal' | 'amounts';
  shares: Share[];
}

export interface Payment {
  id: Id;
  date: string;
  fromId: Id;
  toId: Id;
  amount: number;
}

export type IconKey =
  | 'super' | 'arriendo' | 'servicios' | 'transporte' | 'salidas' | 'hogar' | 'salud' | 'otros'
  | 'viaje' | 'mascota' | 'educacion' | 'regalo' | 'ropa' | 'suscripciones' | 'cafe' | 'deporte';
